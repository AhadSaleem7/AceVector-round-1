import { z } from 'zod';

export const userRoleSchema = z.enum(['admin', 'learner']);
export type UserRole = z.infer<typeof userRoleSchema>;

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(6, 'Password must be at least 6 characters').max(100),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(100),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const createSourceSchema = z.object({
  name: z.string().trim().min(2, 'Source name is required').max(100),
  driveFolderId: z.string().trim().min(5, 'Drive folder ID is required').max(200),
});
export type CreateSourceInput = z.infer<typeof createSourceSchema>;

export const updateWebinarStatusSchema = z.object({
  status: z.enum(['published', 'unpublished']),
});

export const regenerateWebinarSchema = z.object({
  what: z.enum(['summary', 'quiz', 'both']),
});

export const createCourseSchema = z.object({
  title: z.string().trim().min(2, 'Title is required').max(120),
  description: z.string().trim().max(1000).optional(),
});

export const updateCourseSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).optional(),
});

export const setCourseWebinarsSchema = z.object({
  webinarIds: z.array(z.string().min(1)),
});

export const createEnrollmentsSchema = z.object({
  userIds: z.array(z.string().min(1)).min(1, 'Select at least one learner'),
  dueDate: z.string().datetime().optional().or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
});

export const submitQuizAttemptSchema = z.object({
  courseId: z.string().min(1, 'courseId is required'),
  durationSec: z.number().int().nonnegative().optional(),
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        selectedIndex: z.number().int().min(0).max(3),
      }),
    )
    .min(1),
});

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(1000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(20)
    .optional(),
});
export type ChatRequestInput = z.infer<typeof chatRequestSchema>;

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt?: string;
}

export interface AuthResponse {
  token: string;
  user: UserDto;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
  };
}

export interface HealthResponse {
  ok: boolean;
  db: 'up' | 'down';
  embedderReady: boolean;
}

export type SyncStatus = 'completed' | 'partial' | 'failed';
export type SyncRunStatus = 'running' | SyncStatus;
export type SyncStepName = 'fetch' | 'extract' | 'summarise' | 'quiz' | 'embed' | 'publish';
export type WebinarStatus = 'processing' | 'published' | 'failed' | 'unpublished';
export type LearnerStatus = 'atRisk' | 'completed' | 'inProgress' | 'notStarted' | 'unenrolled';

export interface SourceDto {
  id: string;
  name: string;
  driveFolderId: string;
  lastSyncedAt?: string;
  lastSyncStatus?: SyncStatus;
  createdAt: string;
}

export interface SyncStepDto {
  driveFileId: string;
  fileName: string;
  step: SyncStepName;
  status: 'ok' | 'error' | 'skipped';
  ms: number;
  error?: string;
}

export interface SyncRunDto {
  id: string;
  sourceId: string;
  trigger: 'manual' | 'schedule' | 'startup';
  status: SyncRunStatus;
  startedAt: string;
  finishedAt?: string;
  counts: {
    found: number;
    processed: number;
    skipped: number;
    failed: number;
  };
  steps: SyncStepDto[];
}

export interface WebinarListItemDto {
  id: string;
  sourceId: string;
  title: string;
  summary: { en: string; hi: string };
  tags: string[];
  readMinutes: number;
  hasQuiz: boolean;
  status: WebinarStatus;
  driveUrl: string;
  publishedAt?: string;
  error?: string;
}

export interface WebinarDetailDto extends WebinarListItemDto {
  takeaways: { en: string[]; hi: string[] };
  lang?: 'en' | 'hi';
  displaySummary?: string;
  displayTakeaways?: string[];
}

export interface PublicQuizQuestionDto {
  id: string;
  question: string;
  options: string[];
  topic: string;
}

export interface QuizGradeResultItem {
  questionId: string;
  correct: boolean;
  correctIndex: number;
  explanation: string;
}

export interface QuizAttemptResultDto {
  attemptId: string;
  scorePct: number;
  passed: boolean;
  results: QuizGradeResultItem[];
}

export interface ChatCitationDto {
  webinarId: string;
  title: string;
  chunkId: string;
  snippet: string;
}

export interface ChatToolCallTraceDto {
  name: string;
  ms: number;
}

export interface ChatResponseDto {
  answer: string;
  citations: ChatCitationDto[];
  toolCalls: ChatToolCallTraceDto[];
}

export interface LearnerCourseSummaryDto {
  courseId: string;
  title: string;
  description?: string;
  completed: number;
  total: number;
  progressPct: number;
  avgScore: number | null;
  dueDate?: string;
}

export interface CourseWebinarProgressDto {
  webinarId: string;
  title: string;
  readMinutes: number;
  tags: string[];
  status: 'not_started' | 'attempted' | 'passed';
  bestScore: number | null;
  attempts: number;
}

export interface WeakTopicDto {
  topic: string;
  wrongRate: number;
  wrongCount: number;
  totalAnswers: number;
}

export interface AdminLearnerRowDto {
  userId: string;
  name: string;
  email: string;
  coursesEnrolled: number;
  completionPct: number;
  avgScore: number | null;
  lastActive: string | null;
  status: LearnerStatus;
}

export interface CourseAnalyticsDto {
  courseId: string;
  title: string;
  enrolled: number;
  started: number;
  completed: number;
  completionRate: number;
  avgScore: number | null;
  perWebinar: Array<{
    webinarId: string;
    title: string;
    attempts: number;
    avgScore: number | null;
    passRate: number;
  }>;
  hardestQuestions: Array<{
    webinarId: string;
    questionId: string;
    question: string;
    correctRate: number;
    answers: number;
  }>;
}
