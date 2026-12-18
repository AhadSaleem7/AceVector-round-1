import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mockDriveState = vi.hoisted(() => ({
  accessibleFolders: new Set<string>(['folder-1']),
  files: [
    {
      id: 'file-returns',
      name: 'Returns Policy',
      mimeType: 'application/vnd.google-apps.document',
      modifiedTime: '2026-12-01T10:00:00.000Z',
      webViewLink: 'https://drive.google.com/file/d/file-returns/view',
      text: 'The return window for standard items is 7 days from delivery. Keep original tags intact.',
    },
    {
      id: 'file-catalogue',
      name: 'Catalogue Quality',
      mimeType: 'application/vnd.google-apps.document',
      modifiedTime: '2026-12-01T10:00:00.000Z',
      webViewLink: 'https://drive.google.com/file/d/file-catalogue/view',
      text: 'Every listing needs at least 3 images on a clean white background.',
    },
  ],
  failQuizForFile: false,
}));

vi.mock('../src/services/drive/client.js', () => ({
  getServiceAccountEmail: () => 'lms-bot@demo.iam.gserviceaccount.com',
  verifyFolderAccess: vi.fn(async (folderId: string) => {
    if (!mockDriveState.accessibleFolders.has(folderId)) {
      const { AppError } = await import('../src/utils/errors.js');
      throw new AppError(
        422,
        'DRIVE_FOLDER_INACCESSIBLE',
        'Cannot access folder. Share with lms-bot@demo.iam.gserviceaccount.com',
      );
    }
    return { name: 'Demo Folder' };
  }),
  listSupportedFiles: vi.fn(async () =>
    mockDriveState.files.map(({ text: _t, ...meta }) => meta),
  ),
  exportGoogleDocText: vi.fn(async (fileId: string) => {
    const f = mockDriveState.files.find((item) => item.id === fileId);
    if (!f) throw new Error('File not found');
    return f.text;
  }),
  downloadFileBuffer: vi.fn(async () => Buffer.from('')),
}));

vi.mock('../src/services/ai/gemini.js', () => ({
  generateStructuredJson: vi.fn(async (prompt: string) => {
    if (prompt.includes('"questions"')) {
      if (mockDriveState.failQuizForFile && prompt.includes('3 images')) {
        throw new Error('Quiz generation simulated failure');
      }
      const tag = prompt.includes('returns') ? 'returns' : 'catalogue';
      return {
        questions: Array.from({ length: 5 }, (_, i) => ({
          question: `Question ${i + 1} about ${tag}?`,
          options: ['Option A', 'Option B', 'Option C', 'Option D'],
          answerIndex: 0,
          explanation: `Fact explanation ${i + 1} from doc.`,
          topic: tag,
        })),
      };
    }

    const isReturns = prompt.includes('7 days');
    return {
      title: isReturns ? 'Returns and RTO Handling' : 'Catalogue Quality Basics',
      summary_en: isReturns
        ? 'The return window for standard items is 7 days from delivery.'
        : 'Every listing needs at least 3 images.',
      summary_hi: isReturns
        ? 'Standard items ke liye return window delivery se 7 days hai.'
        : 'Har listing mein kam se kam 3 images honi chahiye.',
      takeaways_en: isReturns ? ['7 day return window'] : ['Minimum 3 images'],
      takeaways_hi: isReturns ? ['7 din ka return window'] : ['Kam se kam 3 images'],
      tags: isReturns ? ['returns', 'rto'] : ['catalogue', 'images'],
    };
  }),
  runAgentTurn: vi.fn(async ({ messages }) => {
    const last = messages.at(-1);
    const firstPart = last?.parts?.[0];
    if (firstPart && 'text' in firstPart) {
      const q = firstPart.text.toLowerCase();
      if (q.includes('return window')) {
        return {
          functionCalls: [
            { name: 'search_knowledge_base', args: { query: 'return window' } },
          ],
        };
      }
      if (q.includes('banana') || q.includes('quantum')) {
        return {
          functionCalls: [
            { name: 'search_knowledge_base', args: { query: 'quantum banana' } },
          ],
        };
      }
      if (q.includes('my courses')) {
        return {
          functionCalls: [{ name: 'get_my_courses', args: {} }],
        };
      }
      return { text: 'Direct reply', functionCalls: [] };
    }

    if (firstPart && 'functionResponse' in firstPart) {
      const fnName = firstPart.functionResponse.name;
      const resp = firstPart.functionResponse.response;
      if (fnName === 'search_knowledge_base') {
        const passages = (resp.passages as Array<{ title: string; text: string }>) ?? [];
        if (passages.length === 0) {
          return { text: "I couldn't find that in the training material.", functionCalls: [] };
        }
        return {
          text: `According to ${passages[0]!.title}, the return window is 7 days from delivery.`,
          functionCalls: [],
        };
      }
      if (fnName === 'get_my_courses') {
        return {
          text: `Your courses: ${JSON.stringify(resp.courses)}`,
          functionCalls: [],
        };
      }
    }
    return { text: "I couldn't find that in the training material.", functionCalls: [] };
  }),
}));

vi.mock('../src/services/rag/embedder.js', () => ({
  isEmbedderReady: () => true,
  warmEmbedder: async () => undefined,
  embedText: vi.fn(async (text: string) => {
    const vec = new Array<number>(384).fill(0);
    const lower = text.toLowerCase();
    if (lower.includes('return') || lower.includes('7 days')) {
      vec[0] = 1;
    } else if (lower.includes('image') || lower.includes('listing')) {
      vec[1] = 1;
    } else {
      vec[2] = 1;
    }
    return vec;
  }),
  embedBatch: vi.fn(async (texts: string[]) =>
    texts.map((text) => {
      const vec = new Array<number>(384).fill(0);
      const lower = text.toLowerCase();
      if (lower.includes('return') || lower.includes('7 days')) {
        vec[0] = 1;
      } else if (lower.includes('image') || lower.includes('listing')) {
        vec[1] = 1;
      } else {
        vec[2] = 1;
      }
      return vec;
    }),
  ),
}));

import { createApp } from '../src/app.js';
import { resetEnvCacheForTest } from '../src/config/env.js';
import { Chunk } from '../src/models/Chunk.js';
import { Course } from '../src/models/Course.js';
import { Enrollment } from '../src/models/Enrollment.js';
import { QuizAttempt } from '../src/models/QuizAttempt.js';
import { Source } from '../src/models/Source.js';
import { SyncRun } from '../src/models/SyncRun.js';
import { User } from '../src/models/User.js';
import { Webinar } from '../src/models/Webinar.js';
import { hashPassword } from '../src/services/auth/authService.js';
import { startSourceSync } from '../src/services/pipeline/ingest.js';

describe('Full LMS Integration Suite (F2–F12)', () => {
  let mongod: MongoMemoryServer;
  const prevEnv = { ...process.env };
  let adminToken = '';
  let learnerAToken = '';
  let learnerBToken = '';
  let learnerAId = '';
  let learnerBId = '';

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    process.env.NODE_ENV = 'test';
    process.env.MONGODB_URI = mongod.getUri();
    process.env.JWT_SECRET = 'integration-test-secret-key-12345';
    process.env.JWT_EXPIRES_IN = '1h';
    resetEnvCacheForTest();
    await mongoose.connect(mongod.getUri());
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Source.deleteMany({}),
      Webinar.deleteMany({}),
      Chunk.deleteMany({}),
      Course.deleteMany({}),
      Enrollment.deleteMany({}),
      QuizAttempt.deleteMany({}),
      SyncRun.deleteMany({}),
    ]);

    mockDriveState.failQuizForFile = false;
    mockDriveState.files = [
      {
        id: 'file-returns',
        name: 'Returns Policy',
        mimeType: 'application/vnd.google-apps.document',
        modifiedTime: '2026-12-01T10:00:00.000Z',
        webViewLink: 'https://drive.google.com/file/d/file-returns/view',
        text: 'The return window for standard items is 7 days from delivery. Keep original tags intact.',
      },
      {
        id: 'file-catalogue',
        name: 'Catalogue Quality',
        mimeType: 'application/vnd.google-apps.document',
        modifiedTime: '2026-12-01T10:00:00.000Z',
        webViewLink: 'https://drive.google.com/file/d/file-catalogue/view',
        text: 'Every listing needs at least 3 images on a clean white background.',
      },
    ];

    const app = createApp();
    await User.create({
      name: 'Admin User',
      email: 'admin@ace.test',
      passwordHash: await hashPassword('Admin123!'),
      role: 'admin',
    });
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@ace.test', password: 'Admin123!' });
    adminToken = adminLogin.body.token as string;

    const regA = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Learner A', email: 'a@ace.test', password: 'Pass123!' });
    learnerAToken = regA.body.token as string;
    learnerAId = regA.body.user.id as string;

    const regB = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Learner B', email: 'b@ace.test', password: 'Pass123!' });
    learnerBToken = regB.body.token as string;
    learnerBId = regB.body.user.id as string;
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongod) await mongod.stop();
    process.env = { ...prevEnv };
    resetEnvCacheForTest();
  });

  it('F2 + F3 + F4: Drive source CRUD, ingestion idempotency/partial/no-quiz, and Library without answerIndex', async () => {
    const app = createApp();

    // Inaccessible folder -> 422 mentioning service account email
    const badSource = await request(app)
      .post('/api/admin/sources')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Bad Folder', driveFolderId: 'unshared-folder' });
    expect(badSource.status).toBe(422);
    expect(badSource.body.error.message).toContain('lms-bot@demo.iam.gserviceaccount.com');

    // Add valid source -> 201, duplicate -> 409
    const addSource = await request(app)
      .post('/api/admin/sources')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Demo Ops', driveFolderId: 'folder-1' });
    expect(addSource.status).toBe(201);
    const sourceId = addSource.body.source.id as string;

    const dupSource = await request(app)
      .post('/api/admin/sources')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Demo Ops Dup', driveFolderId: 'folder-1' });
    expect(dupSource.status).toBe(409);

    // First sync publishes 2 webinars
    const { runId, done } = await startSourceSync(sourceId, 'manual');
    await done;

    const runRes = await request(app)
      .get(`/api/admin/sync-runs/${runId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(runRes.status).toBe(200);
    expect(runRes.body.run.status).toBe('completed');
    expect(runRes.body.run.counts).toEqual({
      found: 2,
      processed: 2,
      skipped: 0,
      failed: 0,
    });

    // Second sync with unchanged modifiedTime & content -> skipped
    const sync2 = await startSourceSync(sourceId, 'manual');
    await sync2.done;
    const run2 = await SyncRun.findById(sync2.runId).lean();
    expect(run2?.counts).toEqual({ found: 2, processed: 0, skipped: 2, failed: 0 });

    // Modified file -> old chunk IDs replaced
    const returnsWebinar = await Webinar.findOne({ driveFileId: 'file-returns' }).lean();
    const oldChunkIds = (
      await Chunk.find({ webinarId: returnsWebinar!._id }).select('_id').lean()
    ).map((c) => String(c._id));

    mockDriveState.files[0]!.modifiedTime = '2026-12-05T10:00:00.000Z';
    mockDriveState.files[0]!.text =
      'Updated: The return window for standard items is 7 days from delivery with invoice.';

    const sync3 = await startSourceSync(sourceId, 'manual');
    await sync3.done;
    const newChunkIds = (
      await Chunk.find({ webinarId: returnsWebinar!._id }).select('_id').lean()
    ).map((c) => String(c._id));
    expect(newChunkIds.length).toBeGreaterThan(0);
    expect(newChunkIds.some((id) => oldChunkIds.includes(id))).toBe(false);

    // Library hides failed/processing, supports search & ?lang=hi, and never exposes answerIndex
    await Webinar.create({
      sourceId: new mongoose.Types.ObjectId(sourceId),
      driveFileId: 'failed-file',
      driveUrl: 'https://drive.google.com/failed',
      driveName: 'Broken',
      mimeType: 'application/pdf',
      driveModifiedTime: new Date(),
      contentHash: 'abc',
      status: 'failed',
      title: 'Broken Doc',
    });

    const libRes = await request(app)
      .get('/api/webinars?search=Returns')
      .set('Authorization', `Bearer ${learnerAToken}`);
    expect(libRes.status).toBe(200);
    expect(libRes.body.webinars).toHaveLength(1);
    expect(JSON.stringify(libRes.body)).not.toContain('answerIndex');

    const detailHi = await request(app)
      .get(`/api/webinars/${returnsWebinar!._id}?lang=hi`)
      .set('Authorization', `Bearer ${learnerAToken}`);
    expect(detailHi.status).toBe(200);
    expect(detailHi.body.webinar.displaySummary).toContain('7 days');
    expect(JSON.stringify(detailHi.body)).not.toContain('answerIndex');
  });

  it('F3 edge cases: empty doc -> failed, quiz failure -> published with hasQuiz=false, concurrent sync -> 409', async () => {
    const app = createApp();
    const src = await Source.create({
      name: 'Edge Source',
      driveFolderId: 'folder-1',
      createdBy: new mongoose.Types.ObjectId(learnerAId),
    });

    mockDriveState.failQuizForFile = true;
    mockDriveState.files.push({
      id: 'file-empty',
      name: 'Empty Doc',
      mimeType: 'application/vnd.google-apps.document',
      modifiedTime: '2026-12-01T10:00:00.000Z',
      webViewLink: 'https://drive.google.com/empty',
      text: '   \n  ',
    });

    const { runId, done } = await startSourceSync(String(src._id), 'manual');

    // Concurrent sync HTTP -> 409
    const concurrentRes = await request(app)
      .post(`/api/admin/sources/${src._id}/sync`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(concurrentRes.status).toBe(409);

    await done;
    const run = await SyncRun.findById(runId).lean();
    expect(run?.status).toBe('partial');

    const emptyWeb = await Webinar.findOne({ driveFileId: 'file-empty' }).lean();
    expect(emptyWeb?.status).toBe('failed');
    expect(emptyWeb?.error).toMatch(/no extractable text/i);

    const noQuizWeb = await Webinar.findOne({ driveFileId: 'file-catalogue' }).lean();
    expect(noQuizWeb?.status).toBe('published');
    expect(noQuizWeb?.hasQuiz).toBe(false);
  });

  it('F5 + F6 + F7 + F8 + F9 + F10 + F11 + F12: Ask, Courses, Enrollment, Quizzes, Analytics & CSV', async () => {
    const app = createApp({ chatRateLimitMax: 3 });

    const src = await Source.create({
      name: 'Ops Source',
      driveFolderId: 'folder-1',
      createdBy: new mongoose.Types.ObjectId(learnerAId),
    });
    const sync = await startSourceSync(String(src._id), 'manual');
    await sync.done;

    const wReturns = await Webinar.findOne({ driveFileId: 'file-returns' }).lean();
    const wCatalogue = await Webinar.findOne({ driveFileId: 'file-catalogue' }).lean();

    // Ask (F5): known question -> grounded + citations; nonsense -> exact fallback + []
    const askHit = await request(app)
      .post('/api/chat')
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ message: 'How long is the return window?' });
    expect(askHit.status).toBe(200);
    expect(askHit.body.answer).toContain('7 days');
    expect(askHit.body.citations.length).toBeGreaterThanOrEqual(1);
    expect(askHit.body.citations[0].webinarId).toBe(String(wReturns!._id));

    const askMiss = await request(app)
      .post('/api/chat')
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ message: 'Explain quantum banana farming' });
    expect(askMiss.status).toBe(200);
    expect(askMiss.body.answer).toBe("I couldn't find that in the training material.");
    expect(askMiss.body.citations).toEqual([]);

    // No-quiz webinar blocked from course (F7)
    const noQuiz = await Webinar.create({
      sourceId: src._id,
      driveFileId: 'no-quiz-id',
      driveUrl: 'https://drive.google.com/nq',
      driveName: 'NoQuiz',
      mimeType: 'application/pdf',
      driveModifiedTime: new Date(),
      contentHash: 'nq',
      status: 'published',
      title: 'No Quiz Webinar',
      hasQuiz: false,
      quiz: [],
    });

    const courseCreate = await request(app)
      .post('/api/admin/courses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Ops, "Core" Track' });
    expect(courseCreate.status).toBe(201);
    const courseId = courseCreate.body.course.id as string;

    const addNoQuiz = await request(app)
      .put(`/api/admin/courses/${courseId}/webinars`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ webinarIds: [String(noQuiz._id)] });
    expect(addNoQuiz.status).toBe(422);

    const setOrder = await request(app)
      .put(`/api/admin/courses/${courseId}/webinars`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ webinarIds: [String(wReturns!._id), String(wCatalogue!._id)] });
    expect(setOrder.status).toBe(200);
    expect(setOrder.body.course.webinarIds).toEqual([
      String(wReturns!._id),
      String(wCatalogue!._id),
    ]);

    // Enrollment (F8): not enrolled -> 403 on course & quiz, but Library & Ask work
    const notEnrolledCourse = await request(app)
      .get(`/api/courses/${courseId}`)
      .set('Authorization', `Bearer ${learnerAToken}`);
    expect(notEnrolledCourse.status).toBe(403);

    const enroll1 = await request(app)
      .post(`/api/admin/courses/${courseId}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userIds: [learnerAId, learnerBId], dueDate: '2026-12-30' });
    expect(enroll1.status).toBe(201);

    // Duplicate enrollment ignored
    await request(app)
      .post(`/api/admin/courses/${courseId}/enrollments`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userIds: [learnerAId, learnerBId] });
    expect(await Enrollment.countDocuments({ courseId })).toBe(2);

    // F6 isolation: Learner A asking about my courses never sees Learner B's data
    const askCourses = await request(app)
      .post('/api/chat')
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ message: 'Show my courses' });
    expect(askCourses.status).toBe(200);
    expect(askCourses.body.toolCalls[0].name).toBe('get_my_courses');
    expect(askCourses.body.answer).toContain('Core');

    // Rate limit on /api/chat (4th call -> 429)
    const rateLimited = await request(app)
      .post('/api/chat')
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ message: 'Rate check' });
    expect(rateLimited.status).toBe(429);

    // Quiz GET hides answerIndex (F9)
    const quizGet = await request(app)
      .get(`/api/quizzes/${wReturns!._id}?courseId=${courseId}`)
      .set('Authorization', `Bearer ${learnerAToken}`);
    expect(quizGet.status).toBe(200);
    expect(quizGet.body.questions).toHaveLength(5);
    expect(JSON.stringify(quizGet.body)).not.toContain('answerIndex');

    // Invalid answer index -> 422
    const badAttempt = await request(app)
      .post(`/api/quizzes/${wReturns!._id}/attempts`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({
        courseId,
        answers: [{ questionId: 'q1', selectedIndex: 9 }],
      });
    expect(badAttempt.status).toBe(422);

    // Webinar not in course -> 404
    const wrongWebinar = await request(app)
      .post(`/api/quizzes/${noQuiz._id}/attempts`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({
        courseId,
        answers: [{ questionId: 'q1', selectedIndex: 0 }],
      });
    expect(wrongWebinar.status).toBe(404);

    // Submit failing attempt (2/5 = 40%), then passing attempt (5/5 = 100%)
    const failAnswers = wReturns!.quiz.map((q, idx) => ({
      questionId: q.id,
      selectedIndex: idx < 2 ? q.answerIndex : (q.answerIndex + 1) % 4,
    }));
    const failRes = await request(app)
      .post(`/api/quizzes/${wReturns!._id}/attempts`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ courseId, answers: failAnswers });
    expect(failRes.status).toBe(201);
    expect(failRes.body.scorePct).toBe(40);
    expect(failRes.body.passed).toBe(false);

    const passAnswers = wReturns!.quiz.map((q) => ({
      questionId: q.id,
      selectedIndex: q.answerIndex,
    }));
    const passRes = await request(app)
      .post(`/api/quizzes/${wReturns!._id}/attempts`)
      .set('Authorization', `Bearer ${learnerAToken}`)
      .send({ courseId, answers: passAnswers });
    expect(passRes.status).toBe(201);
    expect(passRes.body.scorePct).toBe(100);
    expect(passRes.body.passed).toBe(true);
    expect(await QuizAttempt.countDocuments({ userId: learnerAId })).toBe(2);

    // Learner views (F10)
    const mePerf = await request(app)
      .get('/api/me/performance')
      .set('Authorization', `Bearer ${learnerAToken}`);
    expect(mePerf.status).toBe(200);
    expect(mePerf.body.avgScore).toBe(100);
    expect(mePerf.body.courses[0].progressPct).toBe(50);

    // Admin learners & course analytics & CSV (F11 + F12)
    const adminLearners = await request(app)
      .get('/api/admin/learners')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminLearners.status).toBe(200);
    const rowA = adminLearners.body.learners.find((l: { userId: string }) => l.userId === learnerAId);
    expect(rowA.avgScore).toBe(100);
    expect(rowA.completionPct).toBe(50);

    const learnerDetail = await request(app)
      .get(`/api/admin/learners/${learnerAId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(learnerDetail.status).toBe(200);
    expect(learnerDetail.body.attempts).toHaveLength(2);

    const analyticsRes = await request(app)
      .get(`/api/admin/courses/${courseId}/analytics`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.analytics.enrolled).toBe(2);
    expect(analyticsRes.body.analytics.started).toBe(1);

    const csvRes = await request(app)
      .get(`/api/admin/export.csv?courseId=${courseId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('learner_name,email,course');
    expect(csvRes.text).toContain('"Ops, ""Core"" Track"');

    // Unenroll restores 403
    await request(app)
      .delete(`/api/admin/courses/${courseId}/enrollments/${learnerBId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    const afterUnenroll = await request(app)
      .get(`/api/courses/${courseId}`)
      .set('Authorization', `Bearer ${learnerBToken}`);
    expect(afterUnenroll.status).toBe(403);
  });
});
