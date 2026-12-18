import { Types } from 'mongoose';
import type {
  AdminLearnerRowDto,
  CourseAnalyticsDto,
  CourseWebinarProgressDto,
  LearnerCourseSummaryDto,
  LearnerStatus,
  UserRole,
  WeakTopicDto,
} from '@acevector/shared';
import {
  AT_RISK_AVG,
  WEAK_TOPIC_MIN_ANSWERS,
  WEAK_TOPIC_WRONG_RATE,
} from '../../config/constants.js';
import { Course } from '../../models/Course.js';
import { Enrollment } from '../../models/Enrollment.js';
import { QuizAttempt, type AttemptAnswerSubdoc } from '../../models/QuizAttempt.js';
import { User } from '../../models/User.js';
import { Webinar } from '../../models/Webinar.js';
import { AppError } from '../../utils/errors.js';

export interface AttemptRecordInput {
  courseId: string;
  webinarId: string;
  scorePct: number;
  passed: boolean;
  answers: AttemptAnswerSubdoc[];
  createdAt: Date;
}

export interface EnrollmentRecordInput {
  courseId: string;
  dueDate?: Date;
  webinarIds: string[];
}

export function computeWeakTopics(attempts: AttemptRecordInput[]): WeakTopicDto[] {
  const stats = new Map<string, { wrong: number; total: number }>();

  for (const attempt of attempts) {
    for (const ans of attempt.answers) {
      const topic = ans.topic.trim().toLowerCase();
      if (!topic) continue;
      const cur = stats.get(topic) ?? { wrong: 0, total: 0 };
      cur.total += 1;
      if (!ans.correct) cur.wrong += 1;
      stats.set(topic, cur);
    }
  }

  const weak: WeakTopicDto[] = [];
  for (const [topic, s] of stats.entries()) {
    if (s.total < WEAK_TOPIC_MIN_ANSWERS) continue;
    const wrongRate = s.wrong / s.total;
    if (wrongRate >= WEAK_TOPIC_WRONG_RATE) {
      weak.push({
        topic,
        wrongRate: Number(wrongRate.toFixed(2)),
        wrongCount: s.wrong,
        totalAnswers: s.total,
      });
    }
  }

  weak.sort((a, b) => b.wrongRate - a.wrongRate || b.wrongCount - a.wrongCount);
  return weak.slice(0, 3);
}

export function computeLearnerSummaryMetrics(
  enrollments: EnrollmentRecordInput[],
  attempts: AttemptRecordInput[],
  now = new Date(),
): {
  coursesEnrolled: number;
  completionPct: number;
  avgScore: number | null;
  attemptedWebinarsCount: number;
  lastActive: Date | null;
  status: LearnerStatus;
  perCourseProgress: Map<string, { completed: number; total: number; progressPct: number; avgScore: number | null }>;
} {
  // Best score per webinar overall (for learner avgScore)
  const bestByWebinar = new Map<string, number>();
  // Best score & passed per (courseId, webinarId)
  const bestByCourseWebinar = new Map<string, number>();
  const passedByCourseWebinar = new Set<string>();
  let lastActive: Date | null = null;

  for (const a of attempts) {
    if (!lastActive || a.createdAt > lastActive) {
      lastActive = a.createdAt;
    }
    const prevWebBest = bestByWebinar.get(a.webinarId);
    if (prevWebBest === undefined || a.scorePct > prevWebBest) {
      bestByWebinar.set(a.webinarId, a.scorePct);
    }

    const key = `${a.courseId}:${a.webinarId}`;
    const prevCourseWebBest = bestByCourseWebinar.get(key);
    if (prevCourseWebBest === undefined || a.scorePct > prevCourseWebBest) {
      bestByCourseWebinar.set(key, a.scorePct);
    }
    if (a.passed) {
      passedByCourseWebinar.add(key);
    }
  }

  const attemptedWebinarsCount = bestByWebinar.size;
  let avgScore: number | null = null;
  if (attemptedWebinarsCount > 0) {
    const sum = Array.from(bestByWebinar.values()).reduce((acc, v) => acc + v, 0);
    avgScore = Math.round(sum / attemptedWebinarsCount);
  }

  const perCourseProgress = new Map<
    string,
    { completed: number; total: number; progressPct: number; avgScore: number | null }
  >();

  let hasOverdueIncomplete = false;
  let progressSum = 0;

  for (const enr of enrollments) {
    const total = enr.webinarIds.length;
    let completed = 0;
    const courseBestScores: number[] = [];

    for (const wid of enr.webinarIds) {
      const key = `${enr.courseId}:${wid}`;
      if (passedByCourseWebinar.has(key)) completed += 1;
      const b = bestByCourseWebinar.get(key);
      if (b !== undefined) courseBestScores.push(b);
    }

    const progressPct = total === 0 ? 0 : Math.round((completed / total) * 100);
    const courseAvg =
      courseBestScores.length === 0
        ? null
        : Math.round(courseBestScores.reduce((s, v) => s + v, 0) / courseBestScores.length);

    perCourseProgress.set(enr.courseId, {
      completed,
      total,
      progressPct,
      avgScore: courseAvg,
    });

    progressSum += progressPct;
    if (enr.dueDate && enr.dueDate < now && progressPct < 100) {
      hasOverdueIncomplete = true;
    }
  }

  const coursesEnrolled = enrollments.length;
  const completionPct =
    coursesEnrolled === 0 ? 0 : Math.round(progressSum / coursesEnrolled);

  let status: LearnerStatus;
  if (coursesEnrolled === 0) {
    status = 'unenrolled';
  } else if (
    hasOverdueIncomplete ||
    (attemptedWebinarsCount >= 2 && avgScore !== null && avgScore < AT_RISK_AVG)
  ) {
    status = 'atRisk';
  } else if (
    enrollments.every((e) => (perCourseProgress.get(e.courseId)?.progressPct ?? 0) === 100)
  ) {
    status = 'completed';
  } else if (attempts.length > 0) {
    status = 'inProgress';
  } else {
    status = 'notStarted';
  }

  return {
    coursesEnrolled,
    completionPct,
    avgScore,
    attemptedWebinarsCount,
    lastActive,
    status,
    perCourseProgress,
  };
}

export async function getLearnerCoursesSummary(
  userId: string,
): Promise<LearnerCourseSummaryDto[]> {
  const userObjId = new Types.ObjectId(userId);
  const enrollments = await Enrollment.find({ userId: userObjId }).lean();
  if (enrollments.length === 0) return [];

  const courseIds = enrollments.map((e) => e.courseId);
  const [courses, attempts] = await Promise.all([
    Course.find({ _id: { $in: courseIds } }).lean(),
    QuizAttempt.find({ userId: userObjId, courseId: { $in: courseIds } }).lean(),
  ]);

  const courseMap = new Map(courses.map((c) => [String(c._id), c]));
  const validEnrollments: EnrollmentRecordInput[] = [];
  for (const enr of enrollments) {
    const c = courseMap.get(String(enr.courseId));
    if (!c) continue;
    validEnrollments.push({
      courseId: String(c._id),
      dueDate: enr.dueDate,
      webinarIds: c.webinarIds.map((w) => String(w)),
    });
  }

  const attemptInputs: AttemptRecordInput[] = attempts.map((a) => ({
    courseId: String(a.courseId),
    webinarId: String(a.webinarId),
    scorePct: a.scorePct,
    passed: a.passed,
    answers: a.answers,
    createdAt: a.createdAt,
  }));

  const metrics = computeLearnerSummaryMetrics(validEnrollments, attemptInputs);

  return validEnrollments.map((enr) => {
    const c = courseMap.get(enr.courseId)!;
    const prog = metrics.perCourseProgress.get(enr.courseId) ?? {
      completed: 0,
      total: 0,
      progressPct: 0,
      avgScore: null,
    };
    return {
      courseId: enr.courseId,
      title: c.title,
      description: c.description,
      completed: prog.completed,
      total: prog.total,
      progressPct: prog.progressPct,
      avgScore: prog.avgScore,
      dueDate: enr.dueDate?.toISOString(),
    };
  });
}

export async function getCourseDetailForUser(
  courseId: string,
  userId: string,
  role: UserRole,
): Promise<{
  courseId: string;
  title: string;
  description?: string;
  dueDate?: string;
  progressPct: number;
  webinars: CourseWebinarProgressDto[];
}> {
  if (!Types.ObjectId.isValid(courseId)) {
    throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
  }

  const course = await Course.findById(courseId).lean();
  if (!course) {
    throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
  }

  const enrollment = await Enrollment.findOne({
    userId: new Types.ObjectId(userId),
    courseId: course._id,
  }).lean();

  if (role !== 'admin' && !enrollment) {
    throw new AppError(403, 'NOT_ENROLLED', 'You are not enrolled in this course');
  }

  const [webinars, attempts] = await Promise.all([
    Webinar.find({ _id: { $in: course.webinarIds } })
      .select('_id title readMinutes tags')
      .lean(),
    QuizAttempt.find({
      userId: new Types.ObjectId(userId),
      courseId: course._id,
    }).lean(),
  ]);

  const webinarMap = new Map(webinars.map((w) => [String(w._id), w]));
  let completedCount = 0;

  const webinarRows: CourseWebinarProgressDto[] = [];
  for (const wid of course.webinarIds) {
    const idStr = String(wid);
    const w = webinarMap.get(idStr);
    if (!w) continue;

    const wAttempts = attempts.filter((a) => String(a.webinarId) === idStr);
    const passed = wAttempts.some((a) => a.passed);
    if (passed) completedCount += 1;
    const bestScore =
      wAttempts.length === 0 ? null : Math.max(...wAttempts.map((a) => a.scorePct));

    webinarRows.push({
      webinarId: idStr,
      title: w.title,
      readMinutes: w.readMinutes,
      tags: w.tags,
      status: passed ? 'passed' : wAttempts.length > 0 ? 'attempted' : 'not_started',
      bestScore,
      attempts: wAttempts.length,
    });
  }

  const progressPct =
    webinarRows.length === 0
      ? 0
      : Math.round((completedCount / webinarRows.length) * 100);

  return {
    courseId: String(course._id),
    title: course.title,
    description: course.description,
    dueDate: enrollment?.dueDate?.toISOString(),
    progressPct,
    webinars: webinarRows,
  };
}

export async function getLearnerPerformance(userId: string) {
  const userObjId = new Types.ObjectId(userId);
  const [courses, allAttempts] = await Promise.all([
    getLearnerCoursesSummary(userId),
    QuizAttempt.find({ userId: userObjId }).sort({ createdAt: -1 }).lean(),
  ]);

  const attemptInputs: AttemptRecordInput[] = allAttempts.map((a) => ({
    courseId: String(a.courseId),
    webinarId: String(a.webinarId),
    scorePct: a.scorePct,
    passed: a.passed,
    answers: a.answers,
    createdAt: a.createdAt,
  }));

  const bestByWebinar = new Map<string, number>();
  for (const a of attemptInputs) {
    const prev = bestByWebinar.get(a.webinarId);
    if (prev === undefined || a.scorePct > prev) bestByWebinar.set(a.webinarId, a.scorePct);
  }
  const avgScore =
    bestByWebinar.size === 0
      ? null
      : Math.round(
          Array.from(bestByWebinar.values()).reduce((s, v) => s + v, 0) / bestByWebinar.size,
        );

  const weakTopics = computeWeakTopics(attemptInputs);

  const webinarIds = Array.from(new Set(allAttempts.map((a) => a.webinarId)));
  const courseIds = Array.from(new Set(allAttempts.map((a) => a.courseId)));
  const [webinarDocs, courseDocs] = await Promise.all([
    Webinar.find({ _id: { $in: webinarIds } }).select('_id title').lean(),
    Course.find({ _id: { $in: courseIds } }).select('_id title').lean(),
  ]);
  const wTitle = new Map(webinarDocs.map((w) => [String(w._id), w.title]));
  const cTitle = new Map(courseDocs.map((c) => [String(c._id), c.title]));

  return {
    avgScore,
    courses,
    weakTopics,
    attempts: allAttempts.map((a) => ({
      id: String(a._id),
      courseId: String(a.courseId),
      courseTitle: cTitle.get(String(a.courseId)) ?? 'Deleted course',
      webinarId: String(a.webinarId),
      webinarTitle: wTitle.get(String(a.webinarId)) ?? 'Webinar',
      scorePct: a.scorePct,
      passed: a.passed,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export async function getAdminLearnersTable(filters: {
  courseId?: string;
  status?: string;
}): Promise<AdminLearnerRowDto[]> {
  const [learners, enrollments, courses, attempts] = await Promise.all([
    User.find({ role: 'learner' }).select('_id name email').sort({ createdAt: -1 }).lean(),
    Enrollment.find().lean(),
    Course.find().select('_id webinarIds').lean(),
    QuizAttempt.find().lean(),
  ]);

  const courseWebinars = new Map(
    courses.map((c) => [String(c._id), c.webinarIds.map((w) => String(w))]),
  );

  const rows: AdminLearnerRowDto[] = [];

  for (const u of learners) {
    const uid = String(u._id);
    const userEnrs = enrollments
      .filter((e) => String(e.userId) === uid)
      .filter((e) => courseWebinars.has(String(e.courseId)));

    if (
      filters.courseId &&
      !userEnrs.some((e) => String(e.courseId) === filters.courseId)
    ) {
      continue;
    }

    const enrInputs: EnrollmentRecordInput[] = userEnrs.map((e) => ({
      courseId: String(e.courseId),
      dueDate: e.dueDate,
      webinarIds: courseWebinars.get(String(e.courseId)) ?? [],
    }));

    const userAttempts: AttemptRecordInput[] = attempts
      .filter((a) => String(a.userId) === uid)
      .map((a) => ({
        courseId: String(a.courseId),
        webinarId: String(a.webinarId),
        scorePct: a.scorePct,
        passed: a.passed,
        answers: a.answers,
        createdAt: a.createdAt,
      }));

    const metrics = computeLearnerSummaryMetrics(enrInputs, userAttempts);

    if (filters.status && metrics.status !== filters.status) {
      continue;
    }

    rows.push({
      userId: uid,
      name: u.name,
      email: u.email,
      coursesEnrolled: metrics.coursesEnrolled,
      completionPct: metrics.completionPct,
      avgScore: metrics.avgScore,
      lastActive: metrics.lastActive?.toISOString() ?? null,
      status: metrics.status,
    });
  }

  return rows;
}

export async function getAdminLearnerDetail(userId: string) {
  if (!Types.ObjectId.isValid(userId)) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Learner not found');
  }
  const user = await User.findById(userId).select('_id name email role').lean();
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Learner not found');
  }

  const [enrollments, attempts] = await Promise.all([
    Enrollment.find({ userId: user._id }).lean(),
    QuizAttempt.find({ userId: user._id }).sort({ createdAt: -1 }).lean(),
  ]);

  const courseIds = enrollments.map((e) => e.courseId);
  const allAttemptCourseIds = attempts.map((a) => a.courseId);
  const allCourses = await Course.find({
    _id: { $in: [...courseIds, ...allAttemptCourseIds] },
  }).lean();
  const courseMap = new Map(allCourses.map((c) => [String(c._id), c]));

  const webinarIdSet = new Set<string>();
  for (const c of allCourses) {
    for (const wid of c.webinarIds) webinarIdSet.add(String(wid));
  }
  for (const a of attempts) webinarIdSet.add(String(a.webinarId));

  const webinars = await Webinar.find({
    _id: { $in: Array.from(webinarIdSet).map((id) => new Types.ObjectId(id)) },
  })
    .select('_id title')
    .lean();
  const webinarTitleMap = new Map(webinars.map((w) => [String(w._id), w.title]));

  const attemptInputs: AttemptRecordInput[] = attempts.map((a) => ({
    courseId: String(a.courseId),
    webinarId: String(a.webinarId),
    scorePct: a.scorePct,
    passed: a.passed,
    answers: a.answers,
    createdAt: a.createdAt,
  }));

  const coursesDetail = enrollments
    .map((enr) => {
      const course = courseMap.get(String(enr.courseId));
      if (!course) return null;

      let completed = 0;
      const webinarRows = course.webinarIds.map((wid) => {
        const widStr = String(wid);
        const wAttempts = attemptInputs.filter(
          (a) => a.courseId === String(course._id) && a.webinarId === widStr,
        );
        const passed = wAttempts.some((a) => a.passed);
        if (passed) completed += 1;
        const bestScore =
          wAttempts.length === 0 ? null : Math.max(...wAttempts.map((a) => a.scorePct));
        return {
          webinarId: widStr,
          title: webinarTitleMap.get(widStr) ?? 'Webinar',
          status: passed ? 'passed' : wAttempts.length > 0 ? 'attempted' : 'not_started',
          bestScore,
          attempts: wAttempts.length,
        };
      });

      const progressPct =
        webinarRows.length === 0
          ? 0
          : Math.round((completed / webinarRows.length) * 100);

      return {
        courseId: String(course._id),
        title: course.title,
        dueDate: enr.dueDate?.toISOString() ?? null,
        progressPct,
        webinars: webinarRows,
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
    },
    courses: coursesDetail,
    weakTopics: computeWeakTopics(attemptInputs),
    attempts: attempts.map((a) => ({
      id: String(a._id),
      courseId: String(a.courseId),
      courseTitle: courseMap.get(String(a.courseId))?.title ?? 'Deleted course',
      webinarId: String(a.webinarId),
      webinarTitle: webinarTitleMap.get(String(a.webinarId)) ?? 'Webinar',
      scorePct: a.scorePct,
      passed: a.passed,
      createdAt: a.createdAt.toISOString(),
    })),
  };
}

export function computeCourseAnalyticsFromData(params: {
  courseId: string;
  title: string;
  webinars: Array<{
    id: string;
    title: string;
    quiz: Array<{ id: string; question: string }>;
  }>;
  enrolledUserIds: string[];
  attempts: Array<{
    userId: string;
    webinarId: string;
    scorePct: number;
    passed: boolean;
    answers: AttemptAnswerSubdoc[];
  }>;
}): CourseAnalyticsDto {
  const enrolled = params.enrolledUserIds.length;
  const webinarIds = params.webinars.map((w) => w.id);

  let started = 0;
  let completed = 0;
  const learnerAvgs: number[] = [];

  for (const uid of params.enrolledUserIds) {
    const userAttempts = params.attempts.filter((a) => a.userId === uid);
    if (userAttempts.length > 0) started += 1;

    const bestByWeb = new Map<string, number>();
    const passedWebs = new Set<string>();
    for (const a of userAttempts) {
      const prev = bestByWeb.get(a.webinarId);
      if (prev === undefined || a.scorePct > prev) bestByWeb.set(a.webinarId, a.scorePct);
      if (a.passed) passedWebs.add(a.webinarId);
    }

    if (webinarIds.length > 0 && webinarIds.every((wid) => passedWebs.has(wid))) {
      completed += 1;
    }

    if (bestByWeb.size > 0) {
      const sum = Array.from(bestByWeb.values()).reduce((s, v) => s + v, 0);
      learnerAvgs.push(sum / bestByWeb.size);
    }
  }

  const completionRate = enrolled === 0 ? 0 : Math.round((completed / enrolled) * 100);
  const avgScore =
    learnerAvgs.length === 0
      ? null
      : Math.round(learnerAvgs.reduce((s, v) => s + v, 0) / learnerAvgs.length);

  const perWebinar = params.webinars.map((w) => {
    const wAttempts = params.attempts.filter((a) => a.webinarId === w.id);
    if (wAttempts.length === 0) {
      return {
        webinarId: w.id,
        title: w.title,
        attempts: 0,
        avgScore: null,
        passRate: 0,
      };
    }
    const wAvg = Math.round(
      wAttempts.reduce((s, a) => s + a.scorePct, 0) / wAttempts.length,
    );
    const passCount = wAttempts.filter((a) => a.passed).length;
    return {
      webinarId: w.id,
      title: w.title,
      attempts: wAttempts.length,
      avgScore: wAvg,
      passRate: Math.round((passCount / wAttempts.length) * 100),
    };
  });

  const questionLookup = new Map<string, string>();
  for (const w of params.webinars) {
    for (const q of w.quiz) {
      questionLookup.set(`${w.id}:${q.id}`, q.question);
    }
  }

  const qStats = new Map<string, { webinarId: string; questionId: string; correct: number; total: number }>();
  for (const a of params.attempts) {
    for (const ans of a.answers) {
      const key = `${a.webinarId}:${ans.questionId}`;
      const cur = qStats.get(key) ?? {
        webinarId: a.webinarId,
        questionId: ans.questionId,
        correct: 0,
        total: 0,
      };
      cur.total += 1;
      if (ans.correct) cur.correct += 1;
      qStats.set(key, cur);
    }
  }

  const hardestQuestions = Array.from(qStats.values())
    .filter((q) => q.total >= 3)
    .map((q) => ({
      webinarId: q.webinarId,
      questionId: q.questionId,
      question: questionLookup.get(`${q.webinarId}:${q.questionId}`) ?? `Question ${q.questionId}`,
      correctRate: Math.round((q.correct / q.total) * 100),
      answers: q.total,
    }))
    .sort((a, b) => a.correctRate - b.correctRate)
    .slice(0, 5);

  return {
    courseId: params.courseId,
    title: params.title,
    enrolled,
    started,
    completed,
    completionRate,
    avgScore,
    perWebinar,
    hardestQuestions,
  };
}

export async function getCourseAnalytics(courseId: string): Promise<CourseAnalyticsDto> {
  if (!Types.ObjectId.isValid(courseId)) {
    throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
  }
  const course = await Course.findById(courseId).lean();
  if (!course) {
    throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
  }

  const [enrollments, webinars, attempts] = await Promise.all([
    Enrollment.find({ courseId: course._id }).select('userId').lean(),
    Webinar.find({ _id: { $in: course.webinarIds } })
      .select('_id title quiz')
      .lean(),
    QuizAttempt.find({ courseId: course._id }).lean(),
  ]);

  const webinarMap = new Map(webinars.map((w) => [String(w._id), w]));
  const orderedWebinars = course.webinarIds
    .map((id) => webinarMap.get(String(id)))
    .filter((w): w is NonNullable<typeof w> => w !== undefined)
    .map((w) => ({
      id: String(w._id),
      title: w.title,
      quiz: w.quiz.map((q) => ({ id: q.id, question: q.question })),
    }));

  return computeCourseAnalyticsFromData({
    courseId: String(course._id),
    title: course.title,
    webinars: orderedWebinars,
    enrolledUserIds: enrollments.map((e) => String(e.userId)),
    attempts: attempts.map((a) => ({
      userId: String(a.userId),
      webinarId: String(a.webinarId),
      scorePct: a.scorePct,
      passed: a.passed,
      answers: a.answers,
    })),
  });
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function generateAnalyticsCsv(courseId?: string): Promise<string> {
  const enrollmentFilter = courseId
    ? { courseId: new Types.ObjectId(courseId) }
    : {};

  const [enrollments, courses, users, attempts] = await Promise.all([
    Enrollment.find(enrollmentFilter).lean(),
    Course.find(courseId ? { _id: new Types.ObjectId(courseId) } : {}).lean(),
    User.find({ role: 'learner' }).select('_id name email').lean(),
    QuizAttempt.find(courseId ? { courseId: new Types.ObjectId(courseId) } : {}).lean(),
  ]);

  const courseMap = new Map(courses.map((c) => [String(c._id), c]));
  const userMap = new Map(users.map((u) => [String(u._id), u]));

  const header = [
    'learner_name',
    'email',
    'course',
    'progress_pct',
    'avg_score',
    'attempts',
    'last_active',
    'status',
    'due_date',
  ].join(',');

  const lines = [header];

  for (const enr of enrollments) {
    const user = userMap.get(String(enr.userId));
    const course = courseMap.get(String(enr.courseId));
    if (!user || !course) continue;

    const uid = String(user._id);
    const cid = String(course._id);
    const userCourseAttempts: AttemptRecordInput[] = attempts
      .filter((a) => String(a.userId) === uid && String(a.courseId) === cid)
      .map((a) => ({
        courseId: cid,
        webinarId: String(a.webinarId),
        scorePct: a.scorePct,
        passed: a.passed,
        answers: a.answers,
        createdAt: a.createdAt,
      }));

    const metrics = computeLearnerSummaryMetrics(
      [
        {
          courseId: cid,
          dueDate: enr.dueDate,
          webinarIds: course.webinarIds.map((w) => String(w)),
        },
      ],
      userCourseAttempts,
    );

    const row = [
      escapeCsvCell(user.name),
      escapeCsvCell(user.email),
      escapeCsvCell(course.title),
      escapeCsvCell(metrics.completionPct),
      escapeCsvCell(metrics.avgScore ?? ''),
      escapeCsvCell(userCourseAttempts.length),
      escapeCsvCell(metrics.lastActive?.toISOString() ?? ''),
      escapeCsvCell(metrics.status),
      escapeCsvCell(enr.dueDate?.toISOString().slice(0, 10) ?? ''),
    ].join(',');

    lines.push(row);
  }

  return lines.join('\n');
}
