import mongoose from 'mongoose';
import { getEnv } from '../src/config/env.js';
import { Course } from '../src/models/Course.js';
import { Enrollment } from '../src/models/Enrollment.js';
import { QuizAttempt } from '../src/models/QuizAttempt.js';
import { User } from '../src/models/User.js';
import { Webinar } from '../src/models/Webinar.js';
import { hashPassword } from '../src/services/auth/authService.js';
import { logger } from '../src/utils/logger.js';

async function seedDemo(): Promise<void> {
  const env = getEnv();
  await mongoose.connect(env.MONGODB_URI, env.MONGODB_DB_NAME ? { dbName: env.MONGODB_DB_NAME } : undefined);

  try {
    const admin = await User.findOne({ role: 'admin' });
    if (!admin) {
      throw new Error('No admin user found. Run `npm run seed` first.');
    }

    const demoUsers = [
      { name: 'Demo Learner — Priya', email: 'priya.demo@acevector.demo' },
      { name: 'Demo Learner — Rohan', email: 'rohan.demo@acevector.demo' },
    ];

    const learners = [];
    for (const u of demoUsers) {
      let doc = await User.findOne({ email: u.email });
      if (!doc) {
        doc = await User.create({
          name: u.name,
          email: u.email,
          passwordHash: await hashPassword('Demo@1234'),
          role: 'learner',
        });
      }
      learners.push(doc);
    }

    const publishedWithQuiz = await Webinar.find({
      status: 'published',
      hasQuiz: true,
    })
      .limit(3)
      .lean();

    if (publishedWithQuiz.length === 0) {
      logger.warn('No published quiz-enabled webinars found; sync Drive first to populate demo course attempts.');
      return;
    }

    let course = await Course.findOne({ title: 'Demo Operations Onboarding' });
    if (!course) {
      course = await Course.create({
        title: 'Demo Operations Onboarding',
        description: 'Demo course seeded for analytics preview.',
        webinarIds: publishedWithQuiz.map((w) => w._id),
        createdBy: admin._id,
      });
    }

    const pastDue = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const futureDue = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    for (let i = 0; i < learners.length; i++) {
      const learner = learners[i]!;
      await Enrollment.updateOne(
        { userId: learner._id, courseId: course._id },
        {
          $setOnInsert: {
            userId: learner._id,
            courseId: course._id,
            assignedBy: admin._id,
            dueDate: i === 1 ? pastDue : futureDue,
          },
        },
        { upsert: true },
      );

      const firstWebinar = publishedWithQuiz[0]!;
      const existingAttempt = await QuizAttempt.findOne({
        userId: learner._id,
        courseId: course._id,
        webinarId: firstWebinar._id,
      });

      if (!existingAttempt && firstWebinar.quiz.length > 0) {
        const passMode = i === 0;
        const answers = firstWebinar.quiz.map((q, idx) => {
          const correct = passMode ? idx < 4 : idx === 0;
          return {
            questionId: q.id,
            selectedIndex: correct ? q.answerIndex : (q.answerIndex + 1) % 4,
            correct,
            topic: q.topic,
          };
        });
        const scorePct = Math.round(
          (answers.filter((a) => a.correct).length / answers.length) * 100,
        );
        await QuizAttempt.create({
          userId: learner._id,
          courseId: course._id,
          webinarId: firstWebinar._id,
          answers,
          scorePct,
          passed: scorePct >= 60,
        });
      }
    }

    logger.info('Demo learners, course, enrollments, and sample attempts seeded');
  } finally {
    await mongoose.disconnect();
  }
}

seedDemo().catch((err) => {
  logger.error({ err }, 'seed:demo failed');
  process.exit(1);
});
