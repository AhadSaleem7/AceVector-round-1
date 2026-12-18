import { Router, type NextFunction, type Request, type Response } from 'express';
import { Types } from 'mongoose';
import {
  createCourseSchema,
  createEnrollmentsSchema,
  setCourseWebinarsSchema,
  updateCourseSchema,
} from '@acevector/shared';
import { Course } from '../../models/Course.js';
import { Enrollment } from '../../models/Enrollment.js';
import { User } from '../../models/User.js';
import { Webinar } from '../../models/Webinar.js';
import { getCourseAnalytics } from '../../services/analytics/analyticsService.js';
import { AppError } from '../../utils/errors.js';

export function createAdminCoursesRouter(): Router {
  const router = Router();

  router.get('/', async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const [courses, enrollments] = await Promise.all([
        Course.find().sort({ createdAt: -1 }).lean(),
        Enrollment.find().select('courseId').lean(),
      ]);

      const countMap = new Map<string, number>();
      for (const e of enrollments) {
        const cid = String(e.courseId);
        countMap.set(cid, (countMap.get(cid) ?? 0) + 1);
      }

      res.status(200).json({
        courses: courses.map((c) => ({
          id: String(c._id),
          title: c.title,
          description: c.description,
          webinarIds: c.webinarIds.map((w) => String(w)),
          enrolledCount: countMap.get(String(c._id)) ?? 0,
          createdAt: c.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = createCourseSchema.parse(req.body);
      const course = await Course.create({
        title: input.title,
        description: input.description,
        webinarIds: [],
        createdBy: new Types.ObjectId(req.auth!.userId),
      });

      res.status(201).json({
        course: {
          id: String(course._id),
          title: course.title,
          description: course.description,
          webinarIds: [],
          enrolledCount: 0,
          createdAt: course.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      const course = await Course.findById(id).lean();
      if (!course) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      res.status(200).json({
        course: {
          id: String(course._id),
          title: course.title,
          description: course.description,
          webinarIds: course.webinarIds.map((w) => String(w)),
          createdAt: course.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      const input = updateCourseSchema.parse(req.body);
      const updated = await Course.findByIdAndUpdate(
        id,
        { $set: input },
        { new: true },
      ).lean();
      if (!updated) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      res.status(200).json({
        course: {
          id: String(updated._id),
          title: updated.title,
          description: updated.description,
          webinarIds: updated.webinarIds.map((w) => String(w)),
          createdAt: updated.createdAt.toISOString(),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      const deleted = await Course.findByIdAndDelete(id);
      if (!deleted) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      await Enrollment.deleteMany({ courseId: deleted._id });
      res.status(200).json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id/webinars', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      const input = setCourseWebinarsSchema.parse(req.body);
      const uniqueIds = Array.from(new Set(input.webinarIds));

      for (const wid of uniqueIds) {
        if (!Types.ObjectId.isValid(wid)) {
          throw new AppError(422, 'INVALID_WEBINAR_ID', `Invalid webinar ID: ${wid}`);
        }
      }

      const objectIds = uniqueIds.map((wid) => new Types.ObjectId(wid));
      const webinars = await Webinar.find({ _id: { $in: objectIds } })
        .select('_id title hasQuiz status')
        .lean();

      if (webinars.length !== objectIds.length) {
        throw new AppError(422, 'WEBINAR_NOT_FOUND', 'One or more selected webinars were not found');
      }

      const noQuiz = webinars.find((w) => !w.hasQuiz);
      if (noQuiz) {
        throw new AppError(
          422,
          'WEBINAR_NO_QUIZ',
          `Webinar "${noQuiz.title}" does not have a quiz and cannot be added to a course`,
        );
      }

      const updated = await Course.findByIdAndUpdate(
        id,
        { $set: { webinarIds: objectIds } },
        { new: true },
      ).lean();

      if (!updated) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }

      res.status(200).json({
        course: {
          id: String(updated._id),
          title: updated.title,
          description: updated.description,
          webinarIds: updated.webinarIds.map((w) => String(w)),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/enrollments', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      const enrollments = await Enrollment.find({ courseId: id }).lean();
      const userIds = enrollments.map((e) => e.userId);
      const users = await User.find({ _id: { $in: userIds } })
        .select('_id name email')
        .lean();
      const userMap = new Map(users.map((u) => [String(u._id), u]));

      res.status(200).json({
        enrollments: enrollments.map((e) => {
          const u = userMap.get(String(e.userId));
          return {
            id: String(e._id),
            userId: String(e.userId),
            name: u?.name ?? 'Unknown',
            email: u?.email ?? '',
            dueDate: e.dueDate?.toISOString(),
            createdAt: e.createdAt.toISOString(),
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/enrollments', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = String(req.params.id ?? '');
      if (!Types.ObjectId.isValid(id)) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }
      const course = await Course.findById(id).lean();
      if (!course) {
        throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
      }

      const input = createEnrollmentsSchema.parse(req.body);
      const dueDate = input.dueDate ? new Date(input.dueDate) : undefined;
      const assignedBy = new Types.ObjectId(req.auth!.userId);

      let added = 0;
      for (const uid of input.userIds) {
        if (!Types.ObjectId.isValid(uid)) continue;
        try {
          const resUpsert = await Enrollment.updateOne(
            { userId: new Types.ObjectId(uid), courseId: course._id },
            {
              $setOnInsert: {
                userId: new Types.ObjectId(uid),
                courseId: course._id,
                assignedBy,
                ...(dueDate ? { dueDate } : {}),
              },
            },
            { upsert: true },
          );
          if (resUpsert.upsertedCount > 0) added += 1;
        } catch {
          // ignore duplicate index races
        }
      }

      res.status(201).json({ ok: true, added });
    } catch (err) {
      next(err);
    }
  });

  router.delete(
    '/:id/enrollments/:userId',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const courseId = String(req.params.id ?? '');
        const userId = String(req.params.userId ?? '');
        if (!Types.ObjectId.isValid(courseId) || !Types.ObjectId.isValid(userId)) {
          throw new AppError(404, 'NOT_FOUND', 'Enrollment not found');
        }
        await Enrollment.deleteOne({
          courseId: new Types.ObjectId(courseId),
          userId: new Types.ObjectId(userId),
        });
        res.status(200).json({ ok: true });
      } catch (err) {
        next(err);
      }
    },
  );

  router.get('/:id/analytics', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const analytics = await getCourseAnalytics(String(req.params.id ?? ''));
      res.status(200).json({ analytics });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
