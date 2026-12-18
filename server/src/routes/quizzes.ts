import { Router, type NextFunction, type Request, type Response } from 'express';
import { submitQuizAttemptSchema } from '@acevector/shared';
import {
  getQuizQuestionsForCourse,
  submitQuizAttemptForCourse,
} from '../services/quiz/quizService.js';
import { AppError } from '../utils/errors.js';

export function createQuizzesRouter(): Router {
  const router = Router();

  router.get('/:webinarId', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const courseId = typeof req.query.courseId === 'string' ? req.query.courseId : '';
      if (!courseId) {
        throw new AppError(422, 'MISSING_COURSE_ID', 'courseId query parameter is required');
      }
      const quiz = await getQuizQuestionsForCourse(
        String(req.params.webinarId ?? ''),
        courseId,
        req.auth!.userId,
        req.auth!.role,
      );
      res.status(200).json(quiz);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:webinarId/attempts', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = submitQuizAttemptSchema.parse(req.body);
      const result = await submitQuizAttemptForCourse({
        webinarId: String(req.params.webinarId ?? ''),
        courseId: body.courseId,
        userId: req.auth!.userId,
        role: req.auth!.role,
        answers: body.answers,
        durationSec: body.durationSec,
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
