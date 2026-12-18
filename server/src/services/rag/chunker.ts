import { CHUNK_CHARS, CHUNK_OVERLAP } from '../../config/constants.js';

export function chunkText(
  text: string,
  chunkChars = CHUNK_CHARS,
  overlap = CHUNK_OVERLAP,
): string[] {
  const clean = text.trim();
  if (!clean) return [];
  if (clean.length <= chunkChars) return [clean];

  const safeOverlap = Math.min(overlap, Math.floor(chunkChars / 2));
  const chunks: string[] = [];
  let start = 0;

  while (start < clean.length) {
    let end = Math.min(start + chunkChars, clean.length);

    if (end < clean.length) {
      const window = clean.slice(start, end);
      const paraBreak = window.lastIndexOf('\n\n');
      const sentenceBreak = Math.max(
        window.lastIndexOf('. '),
        window.lastIndexOf('.\n'),
        window.lastIndexOf('? '),
        window.lastIndexOf('! '),
      );
      const wordBreak = window.lastIndexOf(' ');

      const minCut = Math.floor(chunkChars * 0.45);
      if (paraBreak >= minCut) {
        end = start + paraBreak + 2;
      } else if (sentenceBreak >= minCut) {
        end = start + sentenceBreak + 1;
      } else if (wordBreak >= minCut) {
        end = start + wordBreak;
      }
    }

    const slice = clean.slice(start, end).trim();
    if (slice.length > 0) {
      chunks.push(slice);
    }

    if (end >= clean.length) break;
    const nextStart = Math.max(end - safeOverlap, start + 1);
    start = nextStart;
  }

  return chunks;
}
