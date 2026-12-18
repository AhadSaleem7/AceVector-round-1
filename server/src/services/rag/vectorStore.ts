import { Types } from 'mongoose';
import { Chunk } from '../../models/Chunk.js';

export interface VectorSearchHit {
  chunkId: string;
  webinarId: string;
  score: number;
  text: string;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export async function searchVectorStore(
  queryEmbedding: number[],
  publishedWebinarIds: string[],
  topK: number,
): Promise<{ hits: VectorSearchHit[]; usedFallback: boolean }> {
  if (publishedWebinarIds.length === 0) {
    return { hits: [], usedFallback: false };
  }

  const webinarObjectIds = publishedWebinarIds.map((id) => new Types.ObjectId(id));

  try {
    const rows = await Chunk.aggregate<{
      _id: Types.ObjectId;
      webinarId: Types.ObjectId;
      text: string;
      score: number;
    }>([
      {
        $vectorSearch: {
          index: 'chunk_embedding_idx',
          path: 'embedding',
          queryVector: queryEmbedding,
          numCandidates: 100,
          limit: topK,
          filter: {
            webinarId: { $in: webinarObjectIds },
          },
        },
      },
      {
        $project: {
          _id: 1,
          webinarId: 1,
          text: 1,
          score: { $meta: 'vectorSearchScore' },
        },
      },
    ]);

    return {
      usedFallback: false,
      hits: rows.map((row) => ({
        chunkId: String(row._id),
        webinarId: String(row.webinarId),
        text: row.text,
        score: row.score,
      })),
    };
  } catch {
    // Fallback to in-process cosine similarity when Atlas index is missing or in memory-server tests
    const allChunks = await Chunk.find({
      webinarId: { $in: webinarObjectIds },
    })
      .select('_id webinarId text embedding')
      .lean();

    const scored = allChunks.map((chunk) => ({
      chunkId: String(chunk._id),
      webinarId: String(chunk.webinarId),
      text: chunk.text,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
    }));

    scored.sort((a, b) => b.score - a.score);
    return {
      usedFallback: true,
      hits: scored.slice(0, topK),
    };
  }
}
