import { PDFParse } from 'pdf-parse';
import { MAX_DOC_CHARS } from '../../config/constants.js';
import { AppError } from '../../utils/errors.js';

export function normalizeAndCapText(raw: string): string {
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) {
    throw new AppError(422, 'EMPTY_DOCUMENT', 'Document has no extractable text');
  }

  return normalized.length > MAX_DOC_CHARS
    ? normalized.slice(0, MAX_DOC_CHARS)
    : normalized;
}

export async function extractTextFromPdfBuffer(buffer: Buffer): Promise<string> {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return normalizeAndCapText(result.text ?? '');
  } finally {
    await parser.destroy();
  }
}
