import mongoose from 'mongoose';
import { getEnv } from '../src/config/env.js';
import { Chunk } from '../src/models/Chunk.js';
import { logger } from '../src/utils/logger.js';

async function main(): Promise<void> {
  const env = getEnv();
  await mongoose.connect(env.MONGODB_URI, env.MONGODB_DB_NAME ? { dbName: env.MONGODB_DB_NAME } : undefined);

  try {
    await Chunk.createCollection().catch(() => undefined);
    const collection = Chunk.collection;
    const indexDef = {
      name: 'chunk_embedding_idx',
      type: 'vectorSearch',
      definition: {
        fields: [
          {
            type: 'vector',
            path: 'embedding',
            numDimensions: 384,
            similarity: 'cosine',
          },
          {
            type: 'filter',
            path: 'webinarId',
          },
        ],
      },
    };

    try {
      const existing = await collection.listSearchIndexes('chunk_embedding_idx').toArray();
      if (existing.length > 0) {
        logger.info('Vector search index chunk_embedding_idx already exists');
        return;
      }
    } catch {
      // proceed to createSearchIndex
    }

    await collection.createSearchIndex(indexDef);
    logger.info('Created Atlas vector search index chunk_embedding_idx');
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((err) => {
  logger.error({ err }, 'Failed to create vector search index');
  process.exit(1);
});
