import { describe, expect, it, vi } from 'vitest';
import {
  CHUNK_CHARS,
  CHUNK_OVERLAP,
  MAP_REDUCE_THRESHOLD_CHARS,
  MAX_DOC_CHARS,
} from '../src/config/constants.js';
import {
  buildQuizOutputSchema,
  summaryOutputSchema,
} from '../src/services/ai/schemas.js';
import {
  computeCourseAnalyticsFromData,
  computeLearnerSummaryMetrics,
  computeWeakTopics,
  escapeCsvCell,
} from '../src/services/analytics/analyticsService.js';
import { normalizeAndCapText } from '../src/services/pipeline/extractText.js';
import { gradeQuizAnswers } from '../src/services/quiz/quizService.js';
import { chunkText } from '../src/services/rag/chunker.js';

vi.mock('../src/services/ai/gemini.js', () => ({
  generateStructuredJson: vi.fn(async (prompt: string) => {
    if (prompt.includes('partial_summary')) {
      return { partial_summary: 'Part summary content' };
    }
    return {
      title: 'Merged Webinar Title',
      summary_en: 'Merged English summary with exact facts.',
      summary_hi: 'Merged Hinglish summary.',
      takeaways_en: ['Fact one', 'Fact two'],
      takeaways_hi: ['Fact ek', 'Fact do'],
      tags: ['returns', 'ops'],
    };
  }),
}));

import { generateStructuredJson } from '../src/services/ai/gemini.js';
import { summarizeDocument } from '../src/services/pipeline/ingest.js';

describe('Pipeline & Schema Unit Tests (F3)', () => {
  it('normalizes whitespace, caps at MAX_DOC_CHARS, and throws EMPTY_DOCUMENT on empty text', () => {
    const clean = normalizeAndCapText('  hello   world\r\n\r\n\r\nnext\tline  ');
    expect(clean).toBe('hello world\n\nnext line');

    const huge = 'a'.repeat(MAX_DOC_CHARS + 500);
    expect(normalizeAndCapText(huge).length).toBe(MAX_DOC_CHARS);

    expect(() => normalizeAndCapText('   \n\t  ')).toThrow(/no extractable text/i);
  });

  it('chunks text respecting size and overlap without empty chunks', () => {
    const para = 'Standard return window is 7 days from delivery. '.repeat(35);
    const chunks = chunkText(para, CHUNK_CHARS, CHUNK_OVERLAP);

    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.trim().length).toBeGreaterThan(0);
      expect(c.length).toBeLessThanOrEqual(CHUNK_CHARS + 50);
    }
    expect(chunkText('   ')).toEqual([]);
  });

  it('rejects malformed Gemini summary and quiz JSON via Zod schemas', () => {
    const badSummary = summaryOutputSchema.safeParse({
      title: '',
      summary_en: 'ok',
    });
    expect(badSummary.success).toBe(false);

    const quizSchema = buildQuizOutputSchema(['returns', 'rto']);
    const badTopic = quizSchema.safeParse({
      questions: Array.from({ length: 5 }, (_, i) => ({
        question: `Q${i}`,
        options: ['A', 'B', 'C', 'D'],
        answerIndex: 0,
        explanation: 'Because.',
        topic: 'not-in-tags',
      })),
    });
    expect(badTopic.success).toBe(false);
  });

  it('triggers map-reduce summarization when text exceeds MAP_REDUCE_THRESHOLD_CHARS', async () => {
    vi.mocked(generateStructuredJson).mockClear();
    const longText = 'word '.repeat(Math.ceil((MAP_REDUCE_THRESHOLD_CHARS + 2000) / 5));
    const result = await summarizeDocument(longText);

    expect(result.title).toBe('Merged Webinar Title');
    // 2 map calls + 1 merge call = 3 calls
    expect(vi.mocked(generateStructuredJson).mock.calls.length).toBeGreaterThanOrEqual(3);
  });
});

describe('Quiz Grading Unit Tests (F9)', () => {
  const sampleQuiz = Array.from({ length: 5 }, (_, i) => ({
    id: `q${i + 1}`,
    question: `Question ${i + 1}`,
    options: ['A', 'B', 'C', 'D'],
    answerIndex: 1 as const,
    explanation: `Explanation ${i + 1}`,
    topic: 'returns',
  }));

  it.each([
    [5, 100, true],
    [0, 0, false],
    [3, 60, true],
    [2, 40, false],
  ])('grades %i/5 as %i%% (passed=%s)', (correctCount, expectedPct, expectedPass) => {
    const answers = sampleQuiz.map((q, idx) => ({
      questionId: q.id,
      selectedIndex: idx < correctCount ? 1 : 0,
    }));
    const graded = gradeQuizAnswers(sampleQuiz, answers);
    expect(graded.scorePct).toBe(expectedPct);
    expect(graded.passed).toBe(expectedPass);
  });
});

describe('Analytics & CSV Unit Tests (F11 + F12)', () => {
  it('computes best-score averaging, weak topics, and atRisk rules accurately', () => {
    const now = new Date('2026-12-18T12:00:00Z');
    const overdue = new Date('2026-12-10T12:00:00Z');
    const future = new Date('2026-12-25T12:00:00Z');

    const attempts = [
      {
        courseId: 'c1',
        webinarId: 'w1',
        scorePct: 20,
        passed: false,
        createdAt: new Date('2026-12-11T10:00:00Z'),
        answers: [
          { questionId: 'q1', selectedIndex: 0, correct: false, topic: 'rto' },
          { questionId: 'q2', selectedIndex: 0, correct: false, topic: 'rto' },
          { questionId: 'q3', selectedIndex: 0, correct: true, topic: 'rto' },
          { questionId: 'q4', selectedIndex: 0, correct: false, topic: 'kyc' },
        ],
      },
      {
        courseId: 'c1',
        webinarId: 'w1',
        scorePct: 80,
        passed: true,
        createdAt: new Date('2026-12-12T10:00:00Z'),
        answers: [
          { questionId: 'q1', selectedIndex: 1, correct: true, topic: 'rto' },
          { questionId: 'q2', selectedIndex: 1, correct: true, topic: 'rto' },
        ],
      },
      {
        courseId: 'c1',
        webinarId: 'w2',
        scorePct: 10,
        passed: false,
        createdAt: new Date('2026-12-13T10:00:00Z'),
        answers: [
          { questionId: 'q1', selectedIndex: 0, correct: false, topic: 'kyc' },
          { questionId: 'q2', selectedIndex: 0, correct: false, topic: 'kyc' },
        ],
      },
    ];

    const weak = computeWeakTopics(attempts);
    // rto: 2 wrong / 5 = 0.40 (>= 0.40, >= 3 answers)
    // kyc: 3 wrong / 3 = 1.00
    expect(weak.map((w) => w.topic)).toEqual(['kyc', 'rto']);

    const lowAvgMetrics = computeLearnerSummaryMetrics(
      [{ courseId: 'c1', dueDate: future, webinarIds: ['w1', 'w2'] }],
      attempts,
      now,
    );
    // Best scores: w1=80, w2=10 -> avg=45 (<50 with >=2 attempted webinars -> atRisk)
    expect(lowAvgMetrics.avgScore).toBe(45);
    expect(lowAvgMetrics.status).toBe('atRisk');

    const overdueMetrics = computeLearnerSummaryMetrics(
      [{ courseId: 'c1', dueDate: overdue, webinarIds: ['w1', 'w2'] }],
      [attempts[1]!],
      now,
    );
    expect(overdueMetrics.status).toBe('atRisk');
  });

  it('returns zeros/nulls instead of NaN on empty course analytics and requires >=3 answers for hardest questions', () => {
    const empty = computeCourseAnalyticsFromData({
      courseId: 'c1',
      title: 'Empty Course',
      webinars: [
        {
          id: 'w1',
          title: 'W1',
          quiz: [{ id: 'q1', question: 'Q1?' }],
        },
      ],
      enrolledUserIds: [],
      attempts: [],
    });

    expect(empty.enrolled).toBe(0);
    expect(empty.completionRate).toBe(0);
    expect(empty.avgScore).toBeNull();
    expect(empty.perWebinar[0]?.passRate).toBe(0);
    expect(empty.hardestQuestions).toEqual([]);
  });

  it('escapes commas, quotes, and newlines in CSV cells', () => {
    expect(escapeCsvCell('Ops, "Tier-1"\nCourse')).toBe('"Ops, ""Tier-1""\nCourse"');
    expect(escapeCsvCell('plain')).toBe('plain');
    expect(escapeCsvCell(null)).toBe('');
  });
});
