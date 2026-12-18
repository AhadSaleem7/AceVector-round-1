import mongoose from 'mongoose';
import cron from 'node-cron';
import { createApp } from './app.js';
import { getEnv } from './config/env.js';
import { Source } from './models/Source.js';
import { cleanupStaleSyncRuns, startSourceSync } from './services/pipeline/ingest.js';
import { warmEmbedder } from './services/rag/embedder.js';
import { logger } from './utils/logger.js';

async function syncAllSources(trigger: 'startup' | 'schedule'): Promise<void> {
  const sources = await Source.find().select('_id name').lean();
  for (const s of sources) {
    try {
      await startSourceSync(String(s._id), trigger);
    } catch {
      // ignore 409 if already running
    }
  }
}

async function main(): Promise<void> {
  const env = getEnv();

  await mongoose.connect(env.MONGODB_URI, env.MONGODB_DB_NAME ? { dbName: env.MONGODB_DB_NAME } : undefined);
  logger.info('Connected to MongoDB');

  const cleared = await cleanupStaleSyncRuns();
  if (cleared > 0) {
    logger.warn({ cleared }, 'Marked stale running SyncRuns as failed on startup');
  }

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'AceVector LMS server listening');
  });

  // Warm embedder & trigger startup sync asynchronously so /healthz responds immediately
  warmEmbedder()
    .then(() => {
      logger.info('MiniLM embedder warmed and ready');
      return syncAllSources('startup');
    })
    .catch((err) => {
      logger.warn({ err }, 'Embedder warmup or startup sync warning');
    });

  const intervalMin = Math.max(1, Math.min(59, env.SYNC_INTERVAL_MIN));
  const cronTask = cron.schedule(`*/${intervalMin} * * * *`, () => {
    void syncAllSources('schedule');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down server');
    cronTask.stop();
    server.close(async () => {
      await mongoose.disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error({ err }, 'Fatal server startup error');
  process.exit(1);
});
