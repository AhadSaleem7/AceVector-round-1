import { Router, type NextFunction, type Request, type Response } from 'express';
import { User } from '../../models/User.js';
import {
  generateAnalyticsCsv,
  getAdminLearnerDetail,
  getAdminLearnersTable,
} from '../../services/analytics/analyticsService.js';

export function createAdminLearnersRouter(): Router {
  const router = Router();

  router.get('/learners', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const courseId =
        typeof req.query.courseId === 'string' && req.query.courseId
          ? req.query.courseId
          : undefined;
      const status =
        typeof req.query.status === 'string' && req.query.status
          ? req.query.status
          : undefined;

      const learners = await getAdminLearnersTable({ courseId, status });
      res.status(200).json({ learners });
    } catch (err) {
      next(err);
    }
  });

  router.get('/learners/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const detail = await getAdminLearnerDetail(String(req.params.id ?? ''));
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  });

  router.get('/users', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = req.query.role === 'admin' ? 'admin' : 'learner';
      const users = await User.find({ role })
        .select('_id name email role createdAt')
        .sort({ name: 1 })
        .lean();
      res.status(200).json({
        users: users.map((u) => ({
          id: String(u._id),
          name: u.name,
          email: u.email,
          role: u.role,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export.csv', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const courseId =
        typeof req.query.courseId === 'string' && req.query.courseId
          ? req.query.courseId
          : undefined;
      const csv = await generateAnalyticsCsv(courseId);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="acevector-analytics.csv"');
      res.status(200).send(csv);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
