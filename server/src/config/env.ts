import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';
import { SYNC_INTERVAL_MIN } from './constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Resolve monorepo root cleanly whether running from tsx (server/src/config) or built (server/dist)
export function getRepoRoot(): string {
  const parts = __dirname.split(path.sep);
  const serverIdx = parts.lastIndexOf('server');
  if (serverIdx > 0) {
    return parts.slice(0, serverIdx).join(path.sep) || path.sep;
  }
  return path.resolve(__dirname, '..', '..', '..');
}

const repoRoot = getRepoRoot();
dotenv.config({ path: path.join(repoRoot, '.env') });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_DB_NAME: z.string().optional().default(''),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.5-flash-lite'),
  GOOGLE_SERVICE_ACCOUNT_B64: z.string().optional().default(''),
  TRANSFORMERS_CACHE: z.string().default('./.model-cache'),
  SYNC_INTERVAL_MIN: z.coerce.number().int().positive().default(SYNC_INTERVAL_MIN),
  ADMIN_EMAIL: z.string().optional().default(''),
  ADMIN_PASSWORD: z.string().optional().default(''),
});

export type Env = z.infer<typeof envSchema> & {
  TRANSFORMERS_CACHE_ABS: string;
  CLIENT_ORIGINS: string[];
};

let cachedEnv: Env | null = null;

export function parseEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const missing = result.error.issues.map((issue) => {
      const key = issue.path.join('.') || 'ENV';
      return `${key}: ${issue.message}`;
    });
    throw new Error(`Invalid environment configuration:\n- ${missing.join('\n- ')}`);
  }

  const data = result.data;
  const cacheAbs = path.isAbsolute(data.TRANSFORMERS_CACHE)
    ? data.TRANSFORMERS_CACHE
    : path.resolve(repoRoot, data.TRANSFORMERS_CACHE);

  const clientOrigins = data.CLIENT_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    ...data,
    TRANSFORMERS_CACHE_ABS: cacheAbs,
    CLIENT_ORIGINS: clientOrigins,
  };
}

export function getEnv(): Env {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCacheForTest(): void {
  cachedEnv = null;
}
