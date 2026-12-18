import { Router, type NextFunction, type Request, type Response } from 'express';
import { getCourseDetailForUser } from '../services/analytics/analyticsService.js';

export function createCoursesRouter(): Router {
  const router = Router();

  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const course = await getCourseDetailForUser(
        String(req.params.id ?? ''),
        req.auth!.userId,
        req.auth!.role,
      );
      res.status(200).json({ course });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
