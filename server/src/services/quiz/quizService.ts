import { Types } from 'mongoose';
import type { PublicQuizQuestionDto, QuizAttemptResultDto, QuizGradeResultItem, UserRole } from '@acevector/shared';
import { PASS_MARK } from '../../config/constants.js';
import { Course } from '../../models/Course.js';
import { Enrollment } from '../../models/Enrollment.js';
import { QuizAttempt, type AttemptAnswerSubdoc } from '../../models/QuizAttempt.js';
import { Webinar, type QuizQuestionSubdoc } from '../../models/Webinar.js';
import { AppError } from '../../utils/errors.js';

export interface SubmittedAnswerInput {
  questionId: string;
  selectedIndex: number;
}

export function gradeQuizAnswers(
  questions: QuizQuestionSubdoc[],
  submitted: SubmittedAnswerInput[],
): {
  scorePct: number;
  passed: boolean;
  storedAnswers: AttemptAnswerSubdoc[];
  results: QuizGradeResultItem[];
} {
  if (questions.length === 0) {
    throw new AppError(422, 'NO_QUIZ', 'This webinar does not have a quiz');
  }

  const submittedMap = new Map<string, number>();
  for (const item of submitted) {
    if (
      !Number.isInteger(item.selectedIndex) ||
      item.selectedIndex < 0 ||
      item.selectedIndex > 3
    ) {
      throw new AppError(422, 'INVALID_ANSWER_INDEX', 'Answer index must be between 0 and 3');
    }
    submittedMap.set(item.questionId, item.selectedIndex);
  }

  if (submittedMap.size !== questions.length) {
    throw new AppError(422, 'INCOMPLETE_ANSWERS', 'All quiz questions must be answered');
  }

  let correctCount = 0;
  const storedAnswers: AttemptAnswerSubdoc[] = [];
  const results: QuizGradeResultItem[] = [];

  for (const q of questions) {
    const selected = submittedMap.get(q.id);
    if (selected === undefined) {
      throw new AppError(422, 'INCOMPLETE_ANSWERS', `Missing answer for question ${q.id}`);
    }
    const isCorrect = selected === q.answerIndex;
    if (isCorrect) correctCount += 1;

    storedAnswers.push({
      questionId: q.id,
      selectedIndex: selected,
      correct: isCorrect,
      topic: q.topic,
    });

    results.push({
      questionId: q.id,
      correct: isCorrect,
      correctIndex: q.answerIndex,
      explanation: q.explanation,
    });
  }

  const scorePct = Math.round((correctCount / questions.length) * 100);
  const passed = scorePct >= PASS_MARK;

  return { scorePct, passed, storedAnswers, results };
}

async function assertCourseAccessAndWebinar(
  webinarId: string,
  courseId: string,
  userId: string,
  role: UserRole,
) {
  if (!Types.ObjectId.isValid(courseId) || !Types.ObjectId.isValid(webinarId)) {
    throw new AppError(404, 'NOT_FOUND', 'Course or webinar not found');
  }

  const course = await Course.findById(courseId).lean();
  if (!course) {
    throw new AppError(404, 'COURSE_NOT_FOUND', 'Course not found');
  }

  if (role !== 'admin') {
    const enrolled = await Enrollment.findOne({
      userId: new Types.ObjectId(userId),
      courseId: course._id,
    }).lean();
    if (!enrolled) {
      throw new AppError(403, 'NOT_ENROLLED', 'You are not enrolled in this course');
    }
  }

  const inCourse = course.webinarIds.some((id) => String(id) === webinarId);
  if (!inCourse) {
    throw new AppError(404, 'WEBINAR_NOT_IN_COURSE', 'Webinar does not belong to this course');
  }

  const webinar = await Webinar.findById(webinarId).lean();
  if (!webinar || webinar.status !== 'published' || !webinar.hasQuiz) {
    throw new AppError(404, 'QUIZ_NOT_FOUND', 'Quiz not found for this webinar');
  }

  return { course, webinar };
}

export async function getQuizQuestionsForCourse(
  webinarId: string,
  courseId: string,
  userId: string,
  role: UserRole,
): Promise<{
  webinarId: string;
  courseId: string;
  title: string;
  questions: PublicQuizQuestionDto[];
}> {
  const { webinar } = await assertCourseAccessAndWebinar(webinarId, courseId, userId, role);
  return {
    webinarId: String(webinar._id),
    courseId,
    title: webinar.title,
    questions: webinar.quiz.map((q) => ({
      id: q.id,
      question: q.question,
      options: q.options,
      topic: q.topic,
    })),
  };
}

export async function submitQuizAttemptForCourse(params: {
  webinarId: string;
  courseId: string;
  userId: string;
  role: UserRole;
  answers: SubmittedAnswerInput[];
  durationSec?: number;
}): Promise<QuizAttemptResultDto> {
  const { course, webinar } = await assertCourseAccessAndWebinar(
    params.webinarId,
    params.courseId,
    params.userId,
    params.role,
  );

  const graded = gradeQuizAnswers(webinar.quiz, params.answers);

  const attempt = await QuizAttempt.create({
    userId: new Types.ObjectId(params.userId),
    courseId: course._id,
    webinarId: webinar._id,
    answers: graded.storedAnswers,
    scorePct: graded.scorePct,
    passed: graded.passed,
    durationSec: params.durationSec,
  });

  return {
    attemptId: String(attempt._id),
    scorePct: graded.scorePct,
    passed: graded.passed,
    results: graded.results,
  };
}
