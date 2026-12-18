import { env as transformersEnv, pipeline } from '@huggingface/transformers';
import { getEnv } from '../../config/env.js';

type ExtractorFn = (
  input: string | string[],
  options: { pooling: 'mean'; normalize: boolean },
) => Promise<{ data: Float32Array | number[]; dims?: number[] }>;

let extractorPromise: Promise<ExtractorFn> | null = null;
let ready = false;
let queue: Promise<void> = Promise.resolve();

export function isEmbedderReady(): boolean {
  return ready;
}

async function loadExtractor(): Promise<ExtractorFn> {
  if (!extractorPromise) {
    const configEnv = getEnv();
    transformersEnv.cacheDir = configEnv.TRANSFORMERS_CACHE_ABS;
    transformersEnv.allowLocalModels = true;

    extractorPromise = pipeline(
      'feature-extraction',
      'Xenova/all-MiniLM-L6-v2',
    ).then((fn) => {
      ready = true;
      return fn as unknown as ExtractorFn;
    });
  }
  return extractorPromise;
}

export async function warmEmbedder(): Promise<void> {
  await loadExtractor();
}

export async function embedText(text: string): Promise<number[]> {
  const run = async (): Promise<number[]> => {
    const extractor = await loadExtractor();
    const output = await extractor(text, { pooling: 'mean', normalize: true });
    return Array.from(output.data);
  };

  // Serialize inference calls so 512 MB Render instances do not OOM under concurrency
  const resultPromise = queue.then(run, run);
  queue = resultPromise.then(
    () => undefined,
    () => undefined,
  );
  return resultPromise;
}

export async function embedBatch(texts: string[]): Promise<number[][]> {
  const vectors: number[][] = [];
  for (const text of texts) {
    vectors.push(await embedText(text));
  }
  return vectors;
}
