import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { createSourceSchema } from '@acevector/shared';
import { Source } from '../../models/Source.js';
import { SyncRun } from '../../models/SyncRun.js';
import { verifyFolderAccess } from '../../services/drive/client.js';
import { startSourceSync } from '../../services/pipeline/ingest.js';
import { AppError } from '../../utils/errors.js';

export function createAdminSourcesRouter(): Router {
  const router = Router();

  router.get('/sources', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const sources = await Source.find().sort({ createdAt: -1 }).lean();
      res.status(200).json({
        sources: sources.map((s) => ({
          id: String(s._id),
          name: s.name,
          driveFolderId: s.driveFolderId,
          lastSyncedAt: s.lastSyncedAt?.toISOString(),
          lastSyncStatus: s.lastSyncStatus,
          createdAt: s.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/sources', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = createSourceSchema.parse(req.body);
      const existing = await Source.findOne({ driveFolderId: input.driveFolderId }).lean();
      if (existing) {
        throw new AppError(409, 'SOURCE_EXISTS', 'This Drive folder is already connected');
      }

      await verifyFolderAccess(input.driveFolderId);

      const created = await Source.create({
        name: input.name,
        driveFolderId: input.driveFolderId,
        createdBy: new Types.ObjectId(req.auth!.userId),
      });

      res.status(201).json({
        source: {
          id: String(created._id),
          name: created.name,
          driveFolderId: created.driveFolderId,
          createdAt: created.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/sources/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'SOURCE_NOT_FOUND', 'Drive source not found');
      }

      const running = await SyncRun.findOne({ sourceId: id, status: 'running' }).lean();
      if (running) {
        throw new AppError(409, 'SYNC_IN_PROGRESS', 'Cannot delete source while sync is running');
      }

      const deleted = await Source.findByIdAndDelete(id);
      if (!deleted) {
        throw new AppError(404, 'SOURCE_NOT_FOUND', 'Drive source not found');
      }

      await SyncRun.deleteMany({ sourceId: deleted._id });
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/sources/:id/sync', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'SOURCE_NOT_FOUND', 'Drive source not found');
      }
      const { runId } = await startSourceSync(id, 'manual');
      res.status(202).json({ runId });
    } catch (err) {
      next(err);
    }
  });

  router.get('/sync-runs', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const sourceId = typeof req.query.sourceId === 'string' ? req.query.sourceId : undefined;
      const filter = sourceId && Types.ObjectId.isValid(sourceId) ? { sourceId } : {};
      const runs = await SyncRun.find(filter).sort({ startedAt: -1 }).limit(30).lean();
      res.status(200).json({
        runs: runs.map((r) => ({
          id: String(r._id),
          sourceId: String(r.sourceId),
          trigger: r.trigger,
          status: r.status,
          startedAt: r.startedAt.toISOString(),
          finishedAt: r.finishedAt?.toISOString(),
          counts: r.counts,
          steps: r.steps,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/sync-runs/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'SYNC_RUN_NOT_FOUND', 'Sync run not found');
      }
      const r = await SyncRun.findById(id).lean();
      if (!r) {
        throw new AppError(404, 'SYNC_RUN_NOT_FOUND', 'Sync run not found');
      }
      res.status(200).json({
        run: {
          id: String(r._id),
          sourceId: String(r.sourceId),
          trigger: r.trigger,
          status: r.status,
          startedAt: r.startedAt.toISOString(),
          finishedAt: r.finishedAt?.toISOString(),
          counts: r.counts,
          steps: r.steps,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
