import { GoogleGenAI, Type, type Content, type FunctionDeclaration, type Part } from '@google/genai';
import { z } from 'zod';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';

export type GeminiSchemaType = 'OBJECT' | 'STRING' | 'INTEGER' | 'NUMBER' | 'BOOLEAN' | 'ARRAY';

export interface ToolFunctionSpec {
  name: string;
  description: string;
  parameters?: {
    type: 'OBJECT';
    properties: Record<
      string,
      {
        type: GeminiSchemaType;
        description?: string;
      }
    >;
    required?: string[];
  };
}

export interface AgentTurnCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AgentTurnResult {
  text?: string;
  functionCalls: AgentTurnCall[];
  rawModelContent?: unknown;
}

export interface AgentTurnMessage {
  role: 'user' | 'model';
  parts: Array<
    | { text: string }
    | { functionCall: { id?: string; name: string; args: Record<string, unknown> } }
    | { functionResponse: { id?: string; name: string; response: Record<string, unknown> } }
  >;
  rawModelContent?: unknown;
}

const REQUEST_TIMEOUT_MS = 20000;
const MAX_RETRIES = 2;

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (!client) {
    const env = getEnv();
    if (!env.GEMINI_API_KEY) {
      throw new AppError(500, 'MISSING_GEMINI_KEY', 'GEMINI_API_KEY is not configured');
    }
    client = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }
  return client;
}

function getHttpStatus(err: unknown): number | undefined {
  if (typeof err === 'object' && err !== null) {
    const maybe = err as { status?: unknown; statusCode?: unknown; code?: unknown };
    if (typeof maybe.status === 'number') return maybe.status;
    if (typeof maybe.statusCode === 'number') return maybe.statusCode;
    if (typeof maybe.code === 'number') return maybe.code;
  }
  return undefined;
}

function isRetryable(err: unknown): boolean {
  const status = getHttpStatus(err);
  if (status === 429 || status === 503) return true;
  if (status !== undefined && status >= 400 && status < 500) return false;
  const msg = err instanceof Error ? err.message.toLowerCase() : '';
  return msg.includes('429') || msg.includes('503') || msg.includes('unavailable') || msg.includes('resource_exhausted');
}

async function withRetry<T>(fn: (signal: AbortSignal) => Promise<T>, externalSignal?: AbortSignal): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (externalSignal?.aborted) {
      throw new AppError(504, 'AI_TIMEOUT', 'AI request timed out');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      return await fn(controller.signal);
    } catch (err) {
      lastError = err;
      if (externalSignal?.aborted || attempt === MAX_RETRIES || !isRetryable(err)) {
        throw err;
      }
      const backoffMs = 500 * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, backoffMs));
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }
  throw lastError;
}

function mapSchemaType(t: GeminiSchemaType): Type {
  switch (t) {
    case 'OBJECT':
      return Type.OBJECT;
    case 'STRING':
      return Type.STRING;
    case 'INTEGER':
      return Type.INTEGER;
    case 'NUMBER':
      return Type.NUMBER;
    case 'BOOLEAN':
      return Type.BOOLEAN;
    case 'ARRAY':
      return Type.ARRAY;
  }
}

function toFunctionDeclarations(tools: ToolFunctionSpec[]): FunctionDeclaration[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parameters: tool.parameters
      ? {
          type: Type.OBJECT,
          properties: Object.fromEntries(
            Object.entries(tool.parameters.properties).map(([k, v]) => [
              k,
              { type: mapSchemaType(v.type), description: v.description },
            ]),
          ),
          required: tool.parameters.required,
        }
      : { type: Type.OBJECT, properties: {} },
  }));
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match?.[1]?.trim() ?? trimmed;
}

export async function generateText(
  prompt: string,
  options: { temperature?: number; systemInstruction?: string; signal?: AbortSignal } = {},
): Promise<string> {
  const env = getEnv();
  const ai = getClient();

  const response = await withRetry(
    (abortSignal) =>
      ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: prompt,
        config: {
          temperature: options.temperature ?? 0.2,
          systemInstruction: options.systemInstruction,
          abortSignal,
        },
      }),
    options.signal,
  );

  return (response.text ?? '').trim();
}

export async function generateStructuredJson<T>(
  prompt: string,
  schema: z.ZodType<T>,
  options: { temperature?: number; signal?: AbortSignal } = {},
): Promise<T> {
  const env = getEnv();
  const ai = getClient();
  const temperature = options.temperature ?? 0.2;

  const callJson = async (contents: string): Promise<string> => {
    const response = await withRetry(
      (abortSignal) =>
        ai.models.generateContent({
          model: env.GEMINI_MODEL,
          contents,
          config: {
            temperature,
            responseMimeType: 'application/json',
            abortSignal,
          },
        }),
      options.signal,
    );
    return stripJsonFences(response.text ?? '');
  };

  const firstRaw = await callJson(prompt);
  try {
    const parsed: unknown = JSON.parse(firstRaw);
    return schema.parse(parsed);
  } catch (firstErr) {
    const errDetail = firstErr instanceof Error ? firstErr.message : 'Invalid JSON';
    const repairPrompt = `Your previous response failed JSON/schema validation (${errDetail}).
Return ONLY valid JSON matching the exact schema requested earlier, with no markdown fences.
Previous output:
${firstRaw}`;

    const repairedRaw = await callJson(repairPrompt);
    try {
      const parsed: unknown = JSON.parse(repairedRaw);
      return schema.parse(parsed);
    } catch (secondErr) {
      const detail = secondErr instanceof Error ? secondErr.message : 'Schema validation failed';
      throw new AppError(502, 'AI_INVALID_JSON', `Gemini returned invalid structured JSON: ${detail}`);
    }
  }
}

export async function runAgentTurn(params: {
  systemInstruction: string;
  messages: AgentTurnMessage[];
  tools?: ToolFunctionSpec[];
  signal?: AbortSignal;
}): Promise<AgentTurnResult> {
  const env = getEnv();
  const ai = getClient();

  const contents: Content[] = params.messages.map((m) => {
    if (m.rawModelContent && typeof m.rawModelContent === 'object') {
      return m.rawModelContent as Content;
    }
    const parts: Part[] = m.parts.map((p) => {
      if ('text' in p) return { text: p.text };
      if ('functionCall' in p) return { functionCall: p.functionCall };
      return { functionResponse: p.functionResponse };
    });
    return {
      role: m.role,
      parts,
    };
  });

  const response = await withRetry(
    (abortSignal) =>
      ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents,
        config: {
          systemInstruction: params.systemInstruction,
          temperature: 0.2,
          tools:
            params.tools && params.tools.length > 0
              ? [{ functionDeclarations: toFunctionDeclarations(params.tools) }]
              : undefined,
          abortSignal,
        },
      }),
    params.signal,
  );

  const functionCalls: AgentTurnCall[] = (response.functionCalls ?? [])
    .filter((fc): fc is typeof fc & { name: string } => typeof fc.name === 'string')
    .map((fc) => ({
      id: fc.id,
      name: fc.name,
      args: (fc.args ?? {}) as Record<string, unknown>,
    }));

  return {
    text: response.text?.trim() || undefined,
    functionCalls,
    rawModelContent: response.candidates?.[0]?.content,
  };
}
