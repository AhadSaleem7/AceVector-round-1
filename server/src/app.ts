import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import type { HealthResponse } from '@acevector/shared';
import { getEnv, getRepoRoot } from './config/env.js';
import { requireAuth, requireRole } from './middleware/auth.js';
import { createAuthRateLimiter, createChatRateLimiter } from './middleware/rateLimit.js';
import { createAdminCoursesRouter } from './routes/admin/courses.js';
import { createAdminLearnersRouter } from './routes/admin/learners.js';
import { createAdminSourcesRouter } from './routes/admin/sources.js';
import { createAdminWebinarsRouter } from './routes/admin/webinars.js';
import { createAuthRouter } from './routes/auth.js';
import { createChatRouter } from './routes/chat.js';
import { createCoursesRouter } from './routes/courses.js';
import { createMeRouter } from './routes/me.js';
import { createQuizzesRouter } from './routes/quizzes.js';
import { createWebinarsRouter } from './routes/webinars.js';
import { isEmbedderReady } from './services/rag/embedder.js';
import { errorHandler } from './utils/errors.js';

export interface AppOptions {
  authRateLimitMax?: number;
  chatRateLimitMax?: number;
  isEmbedderReady?: () => boolean;
  isDbUp?: () => boolean;
}

export function createApp(options: AppOptions = {}): Express {
  const env = getEnv();
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.CLIENT_ORIGINS.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: false,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/healthz', (_req: Request, res: Response) => {
    const dbUp = options.isDbUp
      ? options.isDbUp()
      : mongoose.connection.readyState === 1;
    const embedderReady = options.isEmbedderReady
      ? options.isEmbedderReady()
      : isEmbedderReady();

    const payload: HealthResponse = {
      ok: dbUp,
      db: dbUp ? 'up' : 'down',
      embedderReady,
    };

    res.status(200).json(payload);
  });

  app.use('/api/auth', createAuthRateLimiter(options.authRateLimitMax), createAuthRouter());
  app.use('/api/webinars', requireAuth, createWebinarsRouter());
  app.use('/api/me', requireAuth, createMeRouter());
  app.use('/api/courses', requireAuth, createCoursesRouter());
  app.use('/api/quizzes', requireAuth, createQuizzesRouter());
  app.use(
    '/api/chat',
    requireAuth,
    createChatRateLimiter(options.chatRateLimitMax),
    createChatRouter(),
  );

  // Admin routes
  app.use('/api/admin', requireAuth, requireRole('admin'), createAdminSourcesRouter());
  app.use('/api/admin/webinars', requireAuth, requireRole('admin'), createAdminWebinarsRouter());
  app.use('/api/admin/courses', requireAuth, requireRole('admin'), createAdminCoursesRouter());
  app.use('/api/admin', requireAuth, requireRole('admin'), createAdminLearnersRouter());

  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API route not found',
      },
    });
  });

  const clientDistDir = path.join(getRepoRoot(), 'client', 'dist');
  const indexHtmlPath = path.join(clientDistDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    app.use(express.static(clientDistDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(indexHtmlPath);
    });
  }

  app.use(errorHandler);

  return app;
}
