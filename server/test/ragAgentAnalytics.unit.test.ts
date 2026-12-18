import { Types } from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/ai/gemini.js', () => ({
  runAgentTurn: vi.fn(),
}));

vi.mock('../src/services/rag/embedder.js', () => ({
  embedText: vi.fn(async () => [1, 0, 0]),
  isEmbedderReady: () => true,
}));

vi.mock('../src/models/Chunk.js', () => ({
  Chunk: {
    aggregate: vi.fn(),
    find: vi.fn(),
  },
}));

vi.mock('../src/models/Webinar.js', () => ({
  Webinar: {
    find: vi.fn(),
    findOne: vi.fn(),
  },
}));

vi.mock('../src/services/analytics/analyticsService.js', () => ({
  getLearnerPerformance: vi.fn(async (userId: string) => ({
    avgScore: 80,
    courses: [
      {
        courseId: 'c1',
        title: `Course for ${userId}`,
        completed: 1,
        total: 2,
        progressPct: 50,
        avgScore: 80,
      },
    ],
    weakTopics: [],
    attempts: [],
  })),
  getLearnerCoursesSummary: vi.fn(async () => []),
  getCourseDetailForUser: vi.fn(async () => ({
    courseId: 'c1',
    title: 'C1',
    progressPct: 0,
    webinars: [],
  })),
}));

import { AGENT_MAX_TOOL_CALLS } from '../src/config/constants.js';
import { Chunk } from '../src/models/Chunk.js';
import { Webinar } from '../src/models/Webinar.js';
import { runAgentLoop } from '../src/services/agent/agentLoop.js';
import { executeAllowedTool } from '../src/services/agent/toolRegistry.js';
import { runAgentTurn } from '../src/services/ai/gemini.js';
import { getLearnerPerformance } from '../src/services/analytics/analyticsService.js';
import { retrieveChunks } from '../src/services/rag/retriever.js';

describe('RAG Retriever & Cosine Fallback Unit Tests (F5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('falls back to in-process cosine similarity when $vectorSearch throws and drops below RAG_MIN_SCORE', async () => {
    const wid1 = new Types.ObjectId();
    const wid2 = new Types.ObjectId();

    vi.mocked(Webinar.find).mockReturnValue({
      select: () => ({
        lean: async () => [
          { _id: wid1, title: 'Returns Playbook' },
          { _id: wid2, title: 'Unrelated Doc' },
        ],
      }),
    } as never);

    vi.mocked(Chunk.aggregate).mockRejectedValueOnce(new Error('$vectorSearch not supported'));
    vi.mocked(Chunk.find).mockReturnValue({
      select: () => ({
        lean: async () => [
          {
            _id: new Types.ObjectId(),
            webinarId: wid1,
            text: 'Return window is 7 days',
            embedding: [0.9, 0.1, 0],
          },
          {
            _id: new Types.ObjectId(),
            webinarId: wid2,
            text: 'Banana smoothie recipe',
            embedding: [0.05, 0.99, 0],
          },
        ],
      }),
    } as never);

    const hits = await retrieveChunks('return window', 5, 0.3);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.title).toBe('Returns Playbook');
    expect(hits[0]?.score).toBeGreaterThanOrEqual(0.3);
  });
});

describe('Bounded Agent Tool & Loop Unit Tests (F6)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unknown tools and invalid Zod args without throwing', async () => {
    const unknown = await executeAllowedTool('delete_database', {}, {
      userId: 'user-A',
      role: 'learner',
    });
    expect(unknown.rejected).toBe(true);
    expect(String(unknown.payload.error)).toMatch(/unknown tool/i);

    const badArgs = await executeAllowedTool(
      'search_knowledge_base',
      { query: 'hi' },
      { userId: 'user-A', role: 'learner' },
    );
    expect(badArgs.rejected).toBe(true);
    expect(String(badArgs.payload.error)).toMatch(/invalid arguments/i);
  });

  it('ignores any userId passed to get_my_courses and always uses context user', async () => {
    const res = await executeAllowedTool(
      'get_my_courses',
      { userId: 'victim-B' },
      { userId: 'auth-user-A', role: 'learner' },
    );
    expect(vi.mocked(getLearnerPerformance)).toHaveBeenCalledWith('auth-user-A');
    expect(JSON.stringify(res.payload)).toContain('Course for auth-user-A');
    expect(JSON.stringify(res.payload)).not.toContain('victim-B');
  });

  it('stops after AGENT_MAX_TOOL_CALLS and forces a final answer with tools disabled', async () => {
    vi.mocked(runAgentTurn).mockImplementation(async ({ tools }) => {
      if (!tools) {
        return { text: 'Forced final answer after limit.', functionCalls: [] };
      }
      return {
        functionCalls: [{ name: 'get_my_courses', args: {} }],
      };
    });

    const out = await runAgentLoop(
      { userId: 'user-1', role: 'learner' },
      { message: 'Check my courses repeatedly' },
    );

    expect(out.toolCalls).toHaveLength(AGENT_MAX_TOOL_CALLS);
    expect(out.answer).toBe('Forced final answer after limit.');
    const lastCall = vi.mocked(runAgentTurn).mock.calls.at(-1)?.[0];
    expect(lastCall?.tools).toBeUndefined();
  });

  it('aborts hanging model calls cleanly with timeout apology', async () => {
    vi.mocked(runAgentTurn).mockImplementation(async ({ signal }) => {
      return await new Promise((_, reject) => {
        signal?.addEventListener('abort', () => {
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    });

    vi.useFakeTimers();
    const promise = runAgentLoop(
      { userId: 'user-1', role: 'learner' },
      { message: 'Hang forever' },
    );
    await vi.advanceTimersByTimeAsync(26000);
    const res = await promise;
    vi.useRealTimers();

    expect(res.answer).toMatch(/took too long/i);
  });
});
