import crypto from 'node:crypto';
import { z } from 'zod';
import { QUIZ_QUESTIONS } from '../../config/constants.js';
import type { QuizQuestionSubdoc } from '../../models/Webinar.js';

export const summaryOutputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  summary_en: z.string().trim().min(1),
  summary_hi: z.string().trim().min(1),
  takeaways_en: z.array(z.string().trim().min(1)).min(1),
  takeaways_hi: z.array(z.string().trim().min(1)).min(1),
  tags: z
    .array(z.string().trim().toLowerCase().min(1))
    .min(1)
    .max(8),
});

export type SummaryOutput = z.infer<typeof summaryOutputSchema>;

export const partialSummarySchema = z.object({
  partial_summary: z.string().trim().min(1),
});

export type PartialSummaryOutput = z.infer<typeof partialSummarySchema>;

export function buildQuizOutputSchema(allowedTags: string[]) {
  const normalizedAllowed = new Set(allowedTags.map((t) => t.trim().toLowerCase()));

  return z.object({
    questions: z
      .array(
        z.object({
          question: z.string().trim().min(1),
          options: z.array(z.string().trim().min(1)).length(4),
          answerIndex: z.number().int().min(0).max(3),
          explanation: z.string().trim().min(1),
          topic: z
            .string()
            .trim()
            .toLowerCase()
            .refine((t) => normalizedAllowed.has(t), {
              message: `topic must be one of the webinar tags (${Array.from(normalizedAllowed).join(', ')})`,
            }),
        }),
      )
      .length(QUIZ_QUESTIONS),
  });
}

export interface RawQuizQuestion {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
  topic: string;
}

export function finalizeQuizQuestions(rawQuestions: RawQuizQuestion[]): QuizQuestionSubdoc[] {
  return rawQuestions.map((q, index) => {
    const tagged = q.options.map((text, optIdx) => ({
      text,
      isCorrect: optIdx === q.answerIndex,
    }));

    // Fisher-Yates shuffle at ingestion time so answerIndex is unbiased
    for (let i = tagged.length - 1; i > 0; i--) {
      const j = crypto.randomInt(0, i + 1);
      const tmp = tagged[i]!;
      tagged[i] = tagged[j]!;
      tagged[j] = tmp;
    }

    const newAnswerIndex = tagged.findIndex((item) => item.isCorrect);
    return {
      id: `q${index + 1}`,
      question: q.question,
      options: tagged.map((item) => item.text),
      answerIndex: (newAnswerIndex >= 0 ? newAnswerIndex : 0) as 0 | 1 | 2 | 3,
      explanation: q.explanation,
      topic: q.topic,
    };
  });
}
