import path from 'node:path';
import { env as transformersEnv, pipeline } from '@huggingface/transformers';
import dotenv from 'dotenv';
import { getRepoRoot } from '../src/config/env.js';

async function main(): Promise<void> {
  const repoRoot = getRepoRoot();
  dotenv.config({ path: path.join(repoRoot, '.env') });

  const cacheSetting = process.env.TRANSFORMERS_CACHE || './.model-cache';
  const cacheDir = path.isAbsolute(cacheSetting)
    ? cacheSetting
    : path.resolve(repoRoot, cacheSetting);

  transformersEnv.cacheDir = cacheDir;
  transformersEnv.allowLocalModels = true;

  console.log(`Pre-warming Xenova/all-MiniLM-L6-v2 into ${cacheDir}...`);
  await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
  console.log('Embedding model cached and ready.');
}

main().catch((err) => {
  console.error('Failed to warm embedding model:', err);
  process.exit(1);
});
