import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  getLearnerCoursesSummary,
  getLearnerPerformance,
} from '../services/analytics/analyticsService.js';

export function createMeRouter(): Router {
  const router = Router();

  router.get('/courses', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const courses = await getLearnerCoursesSummary(req.auth!.userId);
      res.status(200).json({ courses });
    } catch (err) {
      next(err);
    }
  });

  router.get('/performance', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const performance = await getLearnerPerformance(req.auth!.userId);
      res.status(200).json(performance);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
