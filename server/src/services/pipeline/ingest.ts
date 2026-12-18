import crypto from 'node:crypto';
import type { SyncStepName } from '@acevector/shared';
import { MAP_REDUCE_THRESHOLD_CHARS } from '../../config/constants.js';
import { Chunk } from '../../models/Chunk.js';
import { Source, type SourceDocument } from '../../models/Source.js';
import { SyncRun, type SyncRunDocument, type SyncStepSubdoc } from '../../models/SyncRun.js';
import { Webinar, type QuizQuestionSubdoc } from '../../models/Webinar.js';
import { AppError } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import { generateStructuredJson } from '../ai/gemini.js';
import { buildQuizPrompt } from '../ai/prompts/quizPrompt.js';
import {
  buildMapPartSummaryPrompt,
  buildMergeSummaryPrompt,
  buildSummaryPrompt,
} from '../ai/prompts/summaryPrompt.js';
import {
  buildQuizOutputSchema,
  finalizeQuizQuestions,
  partialSummarySchema,
  summaryOutputSchema,
  type SummaryOutput,
} from '../ai/schemas.js';
import {
  downloadFileBuffer,
  exportGoogleDocText,
  listSupportedFiles,
  type DriveFileMeta,
} from '../drive/client.js';
import { chunkText } from '../rag/chunker.js';
import { embedBatch } from '../rag/embedder.js';
import { extractTextFromPdfBuffer, normalizeAndCapText } from './extractText.js';

function sha256(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function splitForMapReduce(text: string): string[] {
  const parts: string[] = [];
  for (let i = 0; i < text.length; i += MAP_REDUCE_THRESHOLD_CHARS) {
    parts.push(text.slice(i, i + MAP_REDUCE_THRESHOLD_CHARS));
  }
  return parts;
}

export async function summarizeDocument(text: string): Promise<SummaryOutput> {
  if (text.length <= MAP_REDUCE_THRESHOLD_CHARS) {
    return generateStructuredJson(buildSummaryPrompt(text), summaryOutputSchema, {
      temperature: 0.2,
    });
  }

  const parts = splitForMapReduce(text);
  const partials: string[] = [];
  for (const part of parts) {
    const res = await generateStructuredJson(
      buildMapPartSummaryPrompt(part),
      partialSummarySchema,
      { temperature: 0.2 },
    );
    partials.push(res.partial_summary);
  }

  return generateStructuredJson(
    buildMergeSummaryPrompt(partials),
    summaryOutputSchema,
    { temperature: 0.2 },
  );
}

async function fetchAndExtractFile(file: DriveFileMeta): Promise<string> {
  if (file.mimeType === 'application/vnd.google-apps.document') {
    const raw = await exportGoogleDocText(file.id);
    return normalizeAndCapText(raw);
  }
  const buffer = await downloadFileBuffer(file.id);
  return extractTextFromPdfBuffer(buffer);
}

async function buildQuizForDocument(
  text: string,
  summary: SummaryOutput,
): Promise<{ quiz: QuizQuestionSubdoc[]; hasQuiz: boolean; error?: string }> {
  try {
    const quizSource =
      text.length > MAP_REDUCE_THRESHOLD_CHARS
        ? `${summary.summary_en}\n\n${summary.takeaways_en.join('\n')}\n\n${text.slice(0, MAP_REDUCE_THRESHOLD_CHARS)}`
        : text;
    const rawQuiz = await generateStructuredJson(
      buildQuizPrompt(quizSource, summary.tags),
      buildQuizOutputSchema(summary.tags),
      { temperature: 0.2 },
    );
    const quiz = finalizeQuizQuestions(rawQuiz.questions);
    return { quiz, hasQuiz: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Quiz generation failed';
    return { quiz: [], hasQuiz: false, error: msg };
  }
}

async function timeStep<T>(
  steps: SyncStepSubdoc[],
  driveFileId: string,
  fileName: string,
  step: SyncStepName,
  fn: () => Promise<T>,
): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    steps.push({
      driveFileId,
      fileName,
      step,
      status: 'ok',
      ms: Date.now() - start,
    });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    steps.push({
      driveFileId,
      fileName,
      step,
      status: 'error',
      ms: Date.now() - start,
      error: message,
    });
    throw err;
  }
}

async function executeSyncRun(source: SourceDocument, run: SyncRunDocument): Promise<void> {
  const steps: SyncStepSubdoc[] = [];
  const counts = { found: 0, processed: 0, skipped: 0, failed: 0 };

  try {
    const fetchStart = Date.now();
    let files: DriveFileMeta[];
    try {
      files = await listSupportedFiles(source.driveFolderId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to list Drive folder';
      steps.push({
        driveFileId: source.driveFolderId,
        fileName: source.name,
        step: 'fetch',
        status: 'error',
        ms: Date.now() - fetchStart,
        error: msg,
      });
      run.status = 'failed';
      run.steps = steps;
      run.counts = counts;
      run.finishedAt = new Date();
      await run.save();

      source.lastSyncedAt = new Date();
      source.lastSyncStatus = 'failed';
      await source.save();
      return;
    }

    counts.found = files.length;

    for (const file of files) {
      try {
        const text = await timeStep(steps, file.id, file.name, 'extract', () =>
          fetchAndExtractFile(file),
        );

        const contentHash = sha256(text);
        const modifiedTime = new Date(file.modifiedTime);
        const existing = await Webinar.findOne({ driveFileId: file.id });

        if (
          existing &&
          existing.status === 'published' &&
          existing.contentHash === contentHash &&
          existing.driveModifiedTime.getTime() === modifiedTime.getTime()
        ) {
          steps.push({
            driveFileId: file.id,
            fileName: file.name,
            step: 'fetch',
            status: 'skipped',
            ms: 0,
          });
          counts.skipped += 1;
          continue;
        }

        const webinar = await Webinar.findOneAndUpdate(
          { driveFileId: file.id },
          {
            $set: {
              sourceId: source._id,
              driveFileId: file.id,
              driveUrl: file.webViewLink,
              driveName: file.name,
              mimeType: file.mimeType,
              driveModifiedTime: modifiedTime,
              contentHash,
              status: 'processing',
              title: existing?.title ?? file.name,
            },
            $unset: { error: '' },
          },
          { upsert: true, new: true },
        );

        const summary = await timeStep(steps, file.id, file.name, 'summarise', () =>
          summarizeDocument(text),
        );

        const quizStart = Date.now();
        const quizResult = await buildQuizForDocument(text, summary);
        steps.push({
          driveFileId: file.id,
          fileName: file.name,
          step: 'quiz',
          status: quizResult.hasQuiz ? 'ok' : 'error',
          ms: Date.now() - quizStart,
          error: quizResult.error,
        });

        await timeStep(steps, file.id, file.name, 'embed', async () => {
          const textChunks = chunkText(text);
          const embeddings = await embedBatch(textChunks);
          const inserted = await Chunk.insertMany(
            textChunks.map((chunkStr, idx) => ({
              webinarId: webinar._id,
              idx,
              text: chunkStr,
              embedding: embeddings[idx] ?? [],
            })),
          );
          const insertedIds = inserted.map((doc) => doc._id);
          await Chunk.deleteMany({
            webinarId: webinar._id,
            _id: { $nin: insertedIds },
          });
        });

        await timeStep(steps, file.id, file.name, 'publish', async () => {
          const words = text.split(/\s+/).filter(Boolean).length;
          webinar.title = summary.title;
          webinar.summary = { en: summary.summary_en, hi: summary.summary_hi };
          webinar.takeaways = { en: summary.takeaways_en, hi: summary.takeaways_hi };
          webinar.tags = summary.tags;
          webinar.readMinutes = Math.max(1, Math.ceil(words / 200));
          webinar.quiz = quizResult.quiz;
          webinar.hasQuiz = quizResult.hasQuiz;
          webinar.status = 'published';
          webinar.publishedAt = new Date();
          webinar.error = undefined;
          await webinar.save();
        });

        counts.processed += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'File processing failed';
        counts.failed += 1;

        await Webinar.findOneAndUpdate(
          { driveFileId: file.id },
          {
            $set: {
              sourceId: source._id,
              driveFileId: file.id,
              driveUrl: file.webViewLink,
              driveName: file.name,
              mimeType: file.mimeType,
              driveModifiedTime: new Date(file.modifiedTime),
              contentHash: existingFallbackHash(file),
              status: 'failed',
              title: file.name,
              error: msg,
            },
          },
          { upsert: true },
        );
      }
    }

    const finalStatus =
      counts.found > 0 && counts.failed === counts.found
        ? 'failed'
        : counts.failed > 0
          ? 'partial'
          : 'completed';

    run.status = finalStatus;
    run.counts = counts;
    run.steps = steps;
    run.finishedAt = new Date();
    await run.save();

    source.lastSyncedAt = new Date();
    source.lastSyncStatus = finalStatus;
    await source.save();
  } catch (err) {
    logger.error({ err, sourceId: source._id }, 'Unexpected sync run failure');
    run.status = 'failed';
    run.counts = counts;
    run.steps = steps;
    run.finishedAt = new Date();
    await run.save();
  }
}

function existingFallbackHash(file: DriveFileMeta): string {
  return sha256(`failed:${file.id}:${file.modifiedTime}`);
}

export async function startSourceSync(
  sourceId: string,
  trigger: 'manual' | 'schedule' | 'startup',
): Promise<{ runId: string; done: Promise<void> }> {
  const source = await Source.findById(sourceId);
  if (!source) {
    throw new AppError(404, 'SOURCE_NOT_FOUND', 'Drive source not found');
  }

  const running = await SyncRun.findOne({ sourceId: source._id, status: 'running' }).lean();
  if (running) {
    throw new AppError(409, 'SYNC_IN_PROGRESS', 'A sync is already running for this source');
  }

  const run = await SyncRun.create({
    sourceId: source._id,
    trigger,
    status: 'running',
    startedAt: new Date(),
    counts: { found: 0, processed: 0, skipped: 0, failed: 0 },
    steps: [],
  });

  const done = executeSyncRun(source, run).catch((err) => {
    logger.error({ err, runId: run._id }, 'Background sync failed');
  });

  return { runId: String(run._id), done };
}

export async function regenerateWebinar(
  webinarId: string,
  what: 'summary' | 'quiz' | 'both',
): Promise<void> {
  const webinar = await Webinar.findById(webinarId);
  if (!webinar) {
    throw new AppError(404, 'WEBINAR_NOT_FOUND', 'Webinar not found');
  }

  const text = await fetchAndExtractFile({
    id: webinar.driveFileId,
    name: webinar.driveName,
    mimeType: webinar.mimeType,
    modifiedTime: webinar.driveModifiedTime.toISOString(),
    webViewLink: webinar.driveUrl,
  });

  let tags = webinar.tags;
  let summaryEn = webinar.summary.en;
  let takeawaysEn = webinar.takeaways.en;

  if (what === 'summary' || what === 'both') {
    const summary = await summarizeDocument(text);
    webinar.title = summary.title;
    webinar.summary = { en: summary.summary_en, hi: summary.summary_hi };
    webinar.takeaways = { en: summary.takeaways_en, hi: summary.takeaways_hi };
    webinar.tags = summary.tags;
    tags = summary.tags;
    summaryEn = summary.summary_en;
    takeawaysEn = summary.takeaways_en;
  }

  if (what === 'quiz' || what === 'both') {
    const quizResult = await buildQuizForDocument(text, {
      title: webinar.title,
      summary_en: summaryEn,
      summary_hi: webinar.summary.hi,
      takeaways_en: takeawaysEn,
      takeaways_hi: webinar.takeaways.hi,
      tags: tags.length > 0 ? tags : ['training'],
    });
    if (!quizResult.hasQuiz) {
      throw new AppError(502, 'QUIZ_GENERATION_FAILED', quizResult.error ?? 'Quiz regeneration failed');
    }
    webinar.quiz = quizResult.quiz;
    webinar.hasQuiz = true;
  }

  await webinar.save();
}

export async function cleanupStaleSyncRuns(): Promise<number> {
  const res = await SyncRun.updateMany(
    { status: 'running' },
    {
      $set: {
        status: 'failed',
        finishedAt: new Date(),
      },
    },
  );
  return res.modifiedCount;
}
