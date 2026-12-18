import type {
  ChatCitationDto,
  ChatRequestInput,
  ChatResponseDto,
  ChatToolCallTraceDto,
} from '@acevector/shared';
import { AGENT_MAX_TOOL_CALLS, AGENT_TIMEOUT_MS } from '../../config/constants.js';
import { runAgentTurn, type AgentTurnMessage } from '../ai/gemini.js';
import { buildAgentSystemPrompt } from '../ai/prompts/agentSystemPrompt.js';
import type { RetrievedChunk } from '../rag/retriever.js';
import {
  AGENT_TOOL_SPECS,
  executeAllowedTool,
  type AgentUserContext,
} from './toolRegistry.js';

export const NOT_FOUND_ANSWER = "I couldn't find that in the training material.";

function buildCitations(
  answer: string,
  chunks: RetrievedChunk[],
): ChatCitationDto[] {
  if (answer.trim() === NOT_FOUND_ANSWER || chunks.length === 0) {
    return [];
  }

  const lowerAnswer = answer.toLowerCase();
  const matchingTitleChunks = chunks.filter((c) =>
    lowerAnswer.includes(c.title.toLowerCase()),
  );
  const selected = matchingTitleChunks.length > 0 ? matchingTitleChunks : chunks;

  const seen = new Set<string>();
  const citations: ChatCitationDto[] = [];
  for (const c of selected) {
    if (seen.has(c.chunkId)) continue;
    seen.add(c.chunkId);
    citations.push({
      webinarId: c.webinarId,
      title: c.title,
      chunkId: c.chunkId,
      snippet: c.text.slice(0, 200),
    });
  }
  return citations;
}

export async function runAgentLoop(
  ctx: AgentUserContext,
  input: ChatRequestInput,
): Promise<ChatResponseDto> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);

  const toolCallsTrace: ChatToolCallTraceDto[] = [];
  const collectedChunks: RetrievedChunk[] = [];
  let searchCallCount = 0;
  let searchWithResultsCount = 0;
  let nonSearchToolCount = 0;

  try {
    const historyMsgs: AgentTurnMessage[] = (input.history ?? [])
      .slice(-6)
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      }));

    const messages: AgentTurnMessage[] = [
      ...historyMsgs,
      { role: 'user', parts: [{ text: input.message }] },
    ];

    const systemInstruction = buildAgentSystemPrompt();
    let executedCalls = 0;

    while (executedCalls < AGENT_MAX_TOOL_CALLS) {
      const turn = await runAgentTurn({
        systemInstruction,
        messages,
        tools: AGENT_TOOL_SPECS,
        signal: controller.signal,
      });

      if (turn.functionCalls.length === 0) {
        const answer = turn.text || NOT_FOUND_ANSWER;
        if (searchCallCount > 0 && searchWithResultsCount === 0 && nonSearchToolCount === 0) {
          return {
            answer: NOT_FOUND_ANSWER,
            citations: [],
            toolCalls: toolCallsTrace,
          };
        }
        return {
          answer,
          citations: buildCitations(answer, collectedChunks),
          toolCalls: toolCallsTrace,
        };
      }

      messages.push({
        role: 'model',
        rawModelContent: turn.rawModelContent,
        parts: turn.functionCalls.map((fc) => ({
          functionCall: { id: fc.id, name: fc.name, args: fc.args },
        })),
      });

      const responseParts: AgentTurnMessage['parts'] = [];

      for (const fc of turn.functionCalls) {
        if (executedCalls >= AGENT_MAX_TOOL_CALLS) {
          responseParts.push({
            functionResponse: {
              id: fc.id,
              name: fc.name,
              response: { error: 'Tool call limit reached. Provide final answer now.' },
            },
          });
          continue;
        }

        const start = Date.now();
        const result = await executeAllowedTool(fc.name, fc.args, ctx);
        const ms = Date.now() - start;
        executedCalls += 1;

        if (!result.rejected) {
          toolCallsTrace.push({ name: fc.name, ms });
          if (fc.name === 'search_knowledge_base') {
            searchCallCount += 1;
            if (result.retrievedChunks && result.retrievedChunks.length > 0) {
              searchWithResultsCount += 1;
              collectedChunks.push(...result.retrievedChunks);
            }
          } else {
            nonSearchToolCount += 1;
          }
        }

        responseParts.push({
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: result.payload,
          },
        });
      }

      messages.push({
        role: 'user',
        parts: responseParts,
      });
    }

    // Call limit reached: force a final answer with tools disabled
    if (searchCallCount > 0 && searchWithResultsCount === 0 && nonSearchToolCount === 0) {
      return {
        answer: NOT_FOUND_ANSWER,
        citations: [],
        toolCalls: toolCallsTrace,
      };
    }

    const finalTurn = await runAgentTurn({
      systemInstruction,
      messages: [
        ...messages,
        {
          role: 'user',
          parts: [
            {
              text: 'Tool call limit reached. Answer concisely using only the tool results already gathered.',
            },
          ],
        },
      ],
      tools: undefined,
      signal: controller.signal,
    });

    const finalAnswer = finalTurn.text || NOT_FOUND_ANSWER;
    return {
      answer: finalAnswer,
      citations: buildCitations(finalAnswer, collectedChunks),
      toolCalls: toolCallsTrace,
    };
  } catch (err) {
    if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return {
        answer: 'Sorry, that request took too long to answer. Please try a shorter or more specific question.',
        citations: [],
        toolCalls: toolCallsTrace,
      };
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}
