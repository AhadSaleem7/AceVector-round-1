import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import { Webinar } from '../models/Webinar.js';
import { AppError } from '../utils/errors.js';

export function createWebinarsRouter(): Router {
  const router = Router();

  router.get('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
      const tag = typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase() : '';
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const limit = Math.min(50, Math.max(1, Number(req.query.limit ?? 20) || 20));

      const filter: Record<string, unknown> = { status: 'published' };
      if (search) {
        const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        filter.$or = [
          { title: { $regex: escaped, $options: 'i' } },
          { 'summary.en': { $regex: escaped, $options: 'i' } },
          { tags: { $regex: escaped, $options: 'i' } },
        ];
      }
      if (tag) {
        filter.tags = tag;
      }

      const [items, total, allTags] = await Promise.all([
        Webinar.find(filter)
          .select('-quiz')
          .sort({ publishedAt: -1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Webinar.countDocuments(filter),
        Webinar.distinct('tags', { status: 'published' }),
      ]);

      res.status(200).json({
        webinars: items.map((w) => ({
          id: String(w._id),
          sourceId: String(w.sourceId),
          title: w.title,
          summary: w.summary,
          tags: w.tags,
          readMinutes: w.readMinutes,
          hasQuiz: w.hasQuiz,
          status: w.status,
          driveUrl: w.driveUrl,
          publishedAt: w.publishedAt?.toISOString(),
        })),
        tags: (allTags as string[]).sort(),
        pagination: { page, limit, total },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'WEBINAR_NOT_FOUND', 'Webinar not found');
      }

      const lang = req.query.lang === 'hi' ? 'hi' : 'en';
      const webinar = await Webinar.findOne({ _id: id, status: 'published' })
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
          takeaways: webinar.takeaways,
          tags: webinar.tags,
          readMinutes: webinar.readMinutes,
          hasQuiz: webinar.hasQuiz,
          status: webinar.status,
          driveUrl: webinar.driveUrl,
          publishedAt: webinar.publishedAt?.toISOString(),
          lang,
          displaySummary: lang === 'hi' ? webinar.summary.hi : webinar.summary.en,
          displayTakeaways: lang === 'hi' ? webinar.takeaways.hi : webinar.takeaways.en,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
