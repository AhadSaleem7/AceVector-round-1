import { Types } from 'mongoose';
import { z } from 'zod';
import type { UserRole } from '@acevector/shared';
import { RAG_TOP_K } from '../../config/constants.js';
import { Webinar } from '../../models/Webinar.js';
import type { ToolFunctionSpec } from '../ai/gemini.js';
import {
  getCourseDetailForUser,
  getLearnerCoursesSummary,
  getLearnerPerformance,
} from '../analytics/analyticsService.js';
import { retrieveChunks, type RetrievedChunk } from '../rag/retriever.js';

export interface AgentUserContext {
  userId: string;
  role: UserRole;
}

export const searchKnowledgeBaseArgsSchema = z.object({
  query: z.string().trim().min(3).max(200),
  topK: z.number().int().min(1).max(8).optional(),
});

export const getWebinarArgsSchema = z.object({
  webinarId: z.string().trim().min(1),
});

export const getMyCoursesArgsSchema = z.object({}).passthrough();

export const recommendNextArgsSchema = z.object({
  courseId: z.string().trim().optional(),
});

export const AGENT_TOOL_SPECS: ToolFunctionSpec[] = [
  {
    name: 'search_knowledge_base',
    description:
      'Search published training webinar passages using semantic similarity. Call this for any question about company training content or policies.',
    parameters: {
      type: 'OBJECT',
      properties: {
        query: {
          type: 'STRING',
          description: 'Search query (3 to 200 characters)',
        },
        topK: {
          type: 'INTEGER',
          description: 'Optional number of chunks to return (1 to 8, default 5)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_webinar',
    description: 'Fetch full summary, takeaways, and tags for a specific published webinar ID.',
    parameters: {
      type: 'OBJECT',
      properties: {
        webinarId: {
          type: 'STRING',
          description: 'The MongoDB ID of the published webinar',
        },
      },
      required: ['webinarId'],
    },
  },
  {
    name: 'get_my_courses',
    description:
      "Get the authenticated user's enrolled courses, due dates, completion progress, average scores, and weak topics.",
    parameters: {
      type: 'OBJECT',
      properties: {},
    },
  },
  {
    name: 'recommend_next',
    description:
      'Recommend the next webinar the user should study or revisit based on due dates, incomplete webinars, and lowest quiz scores.',
    parameters: {
      type: 'OBJECT',
      properties: {
        courseId: {
          type: 'STRING',
          description: 'Optional course ID to scope the recommendation',
        },
      },
    },
  },
];

export type AllowedToolName =
  | 'search_knowledge_base'
  | 'get_webinar'
  | 'get_my_courses'
  | 'recommend_next';

const ALLOWED_TOOLS = new Set<string>([
  'search_knowledge_base',
  'get_webinar',
  'get_my_courses',
  'recommend_next',
]);

export function isAllowedTool(name: string): name is AllowedToolName {
  return ALLOWED_TOOLS.has(name);
}

export async function executeAllowedTool(
  name: string,
  rawArgs: Record<string, unknown>,
  ctx: AgentUserContext,
): Promise<{
  payload: Record<string, unknown>;
  retrievedChunks?: RetrievedChunk[];
  rejected?: boolean;
}> {
  if (!isAllowedTool(name)) {
    return {
      rejected: true,
      payload: { error: `Unknown tool "${name}" is not allowed.` },
    };
  }

  switch (name) {
    case 'search_knowledge_base': {
      const parsed = searchKnowledgeBaseArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          rejected: true,
          payload: { error: `Invalid arguments: ${parsed.error.message}` },
        };
      }
      const chunks = await retrieveChunks(parsed.data.query, parsed.data.topK ?? RAG_TOP_K);
      return {
        retrievedChunks: chunks,
        payload: {
          passages: chunks.map((c) => ({
            chunkId: c.chunkId,
            webinarId: c.webinarId,
            title: c.title,
            text: `<<<DATA>>>\n${c.text}\n<<<END_DATA>>>`,
            score: c.score,
          })),
        },
      };
    }

    case 'get_webinar': {
      const parsed = getWebinarArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          rejected: true,
          payload: { error: `Invalid arguments: ${parsed.error.message}` },
        };
      }
      if (!Types.ObjectId.isValid(parsed.data.webinarId)) {
        return { payload: { error: 'Webinar not found' } };
      }
      const webinar = await Webinar.findOne({
        _id: parsed.data.webinarId,
        status: 'published',
      })
        .select('_id title summary takeaways tags')
        .lean();

      if (!webinar) {
        return { payload: { error: 'Published webinar not found' } };
      }

      return {
        payload: {
          id: String(webinar._id),
          title: webinar.title,
          summary: webinar.summary,
          takeaways: webinar.takeaways,
          tags: webinar.tags,
        },
      };
    }

    case 'get_my_courses': {
      // Strictly ignore any userId passed in rawArgs; always use ctx.userId from JWT
      getMyCoursesArgsSchema.parse(rawArgs);
      const perf = await getLearnerPerformance(ctx.userId);
      return {
        payload: {
          courses: perf.courses.map((c) => ({
            courseId: c.courseId,
            title: c.title,
            dueDate: c.dueDate ?? null,
            completed: c.completed,
            total: c.total,
            avgScore: c.avgScore,
            weakTopics: perf.weakTopics.map((w) => w.topic),
          })),
        },
      };
    }

    case 'recommend_next': {
      const parsed = recommendNextArgsSchema.safeParse(rawArgs);
      if (!parsed.success) {
        return {
          rejected: true,
          payload: { error: `Invalid arguments: ${parsed.error.message}` },
        };
      }

      const courses = await getLearnerCoursesSummary(ctx.userId);
      const filtered = parsed.data.courseId
        ? courses.filter((c) => c.courseId === parsed.data.courseId)
        : courses;

      if (filtered.length === 0) {
        return { payload: { recommendation: null } };
      }

      // Sort by earliest dueDate first (nulls last)
      const sorted = [...filtered].sort((a, b) => {
        if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
        if (a.dueDate) return -1;
        if (b.dueDate) return 1;
        return 0;
      });

      for (const c of sorted) {
        const detail = await getCourseDetailForUser(c.courseId, ctx.userId, ctx.role);
        const nextIncomplete = detail.webinars.find((w) => w.status !== 'passed');
        if (nextIncomplete) {
          return {
            payload: {
              recommendation: {
                webinarId: nextIncomplete.webinarId,
                title: nextIncomplete.title,
                courseId: c.courseId,
                reason: c.dueDate
                  ? `Next incomplete webinar in "${c.title}" (due ${c.dueDate.slice(0, 10)}).`
                  : `Next incomplete webinar in "${c.title}".`,
              },
            },
          };
        }
      }

      // All passed: find lowest-scoring passed webinar to revisit
      let lowest: { webinarId: string; title: string; courseId: string; score: number } | null =
        null;
      for (const c of sorted) {
        const detail = await getCourseDetailForUser(c.courseId, ctx.userId, ctx.role);
        for (const w of detail.webinars) {
          if (w.bestScore !== null && (!lowest || w.bestScore < lowest.score)) {
            lowest = {
              webinarId: w.webinarId,
              title: w.title,
              courseId: c.courseId,
              score: w.bestScore,
            };
          }
        }
      }

      if (lowest) {
        return {
          payload: {
            recommendation: {
              webinarId: lowest.webinarId,
              title: lowest.title,
              courseId: lowest.courseId,
              reason: `All assigned webinars are passed; "${lowest.title}" has your lowest best score (${lowest.score}%) to revisit.`,
            },
          },
        };
      }

      return { payload: { recommendation: null } };
    }
  }
}
