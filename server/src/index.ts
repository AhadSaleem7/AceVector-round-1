import express from 'express';
import mongoose from 'mongoose';
import { createApp } from './app.js';
import { getEnv } from './config/env.js';

let connectPromise: Promise<typeof mongoose> | null = null;

async function ensureDbConnected(): Promise<void> {
  if (mongoose.connection.readyState === 1) return;
  if (!connectPromise) {
    const env = getEnv();
    connectPromise = mongoose
      .connect(env.MONGODB_URI, env.MONGODB_DB_NAME ? { dbName: env.MONGODB_DB_NAME } : undefined)
      .catch((err) => {
        connectPromise = null;
        throw err;
      });
  }
  await connectPromise;
}

const entry = express();

entry.use(async (_req, _res, next) => {
  try {
    await ensureDbConnected();
    next();
  } catch (err) {
    next(err);
  }
});

entry.use(createApp());

export default entry;
