import { RAG_MIN_SCORE, RAG_TOP_K } from '../../config/constants.js';
import { Webinar } from '../../models/Webinar.js';
import { embedText } from './embedder.js';
import { searchVectorStore } from './vectorStore.js';

export interface RetrievedChunk {
  chunkId: string;
  webinarId: string;
  title: string;
  text: string;
  score: number;
}

export async function retrieveChunks(
  query: string,
  topK = RAG_TOP_K,
  minScore = RAG_MIN_SCORE,
): Promise<RetrievedChunk[]> {
  const published = await Webinar.find({ status: 'published' })
    .select('_id title')
    .lean();

  if (published.length === 0) return [];

  const titleById = new Map<string, string>();
  const publishedIds: string[] = [];
  for (const w of published) {
    const id = String(w._id);
    publishedIds.push(id);
    titleById.set(id, w.title);
  }

  const queryVector = await embedText(query);
  const { hits } = await searchVectorStore(queryVector, publishedIds, topK);

  return hits
    .filter((h) => h.score >= minScore && titleById.has(h.webinarId))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map((h) => ({
      chunkId: h.chunkId,
      webinarId: h.webinarId,
      title: titleById.get(h.webinarId)!,
      text: h.text,
      score: Number(h.score.toFixed(4)),
    }));
}
