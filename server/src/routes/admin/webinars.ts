import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { regenerateWebinarSchema, updateWebinarStatusSchema } from '@acevector/shared';
import { Webinar } from '../../models/Webinar.js';
import { regenerateWebinar } from '../../services/pipeline/ingest.js';
import { AppError } from '../../utils/errors.js';

export function createAdminWebinarsRouter(): Router {
  const router = Router();

  router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const webinars = await Webinar.find()
        .select('-quiz')
        .sort({ updatedAt: -1 })
        .lean();

      res.status(200).json({
        webinars: webinars.map((w) => ({
          id: String(w._id),
          sourceId: String(w.sourceId),
          title: w.title,
          summary: w.summary,
          tags: w.tags,
          readMinutes: w.readMinutes,
          hasQuiz: w.hasQuiz,
          status: w.status,
          error: w.error,
          driveUrl: w.driveUrl,
          publishedAt: w.publishedAt?.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'WEBINAR_NOT_FOUND', 'Webinar not found');
      }
      const input = updateWebinarStatusSchema.parse(req.body);
      const webinar = await Webinar.findByIdAndUpdate(
        id,
        {
          $set: {
            status: input.status,
            ...(input.status === 'published' ? { publishedAt: new Date() } : {}),
          },
        },
        { new: true },
      )
        .select('-quiz')
        .lean();

      if (!webinar) {
        throw new AppError(404, 'WEBINAR_NOT_FOUND', 'Webinar not found');
      }

      res.status(200).json({
        webinar: {
          id: String(webinar._id),
          sourceId: String(webinar.sourceId),
          title: webinar.title,
          summary: webinar.summary,
          tags: webinar.tags,
          readMinutes: webinar.readMinutes,
          hasQuiz: webinar.hasQuiz,
          status: webinar.status,
          error: webinar.error,
          driveUrl: webinar.driveUrl,
          publishedAt: webinar.publishedAt?.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/regenerate', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'WEBINAR_NOT_FOUND', 'Webinar not found');
      }
      const input = regenerateWebinarSchema.parse(req.body);
      await regenerateWebinar(id, input.what);
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
