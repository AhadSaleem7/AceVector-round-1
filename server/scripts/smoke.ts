import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { z } from 'zod';
import { getEnv, getRepoRoot } from '../src/config/env.js';
import { generateStructuredJson, generateText, runAgentTurn } from '../src/services/ai/gemini.js';
import { exportGoogleDocText, listSupportedFiles } from '../src/services/drive/client.js';
import { embedText } from '../src/services/rag/embedder.js';
import { cosineSimilarity } from '../src/services/rag/vectorStore.js';

async function main(): Promise<void> {
  const repoRoot = getRepoRoot();
  const envPath = path.join(repoRoot, '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error('Missing .env file at repo root. Copy .env.example to .env and fill credentials.');
  }

  const env = getEnv();
  if (!env.MONGODB_URI) throw new Error('Missing MONGODB_URI in .env');
  if (!env.GEMINI_API_KEY) throw new Error('Missing GEMINI_API_KEY in .env');
  if (!env.GOOGLE_SERVICE_ACCOUNT_B64) throw new Error('Missing GOOGLE_SERVICE_ACCOUNT_B64 in .env');

  // 1. MiniLM embeddings check
  const vRefund = await embedText('refund policy');
  const vReturn = await embedText('return window');
  const vBanana = await embedText('banana smoothie');
  const vRefund2 = await embedText('refund policy');

  if (vRefund.length !== 384) throw new Error(`Expected 384-dim embedding, got ${vRefund.length}`);
  const norm = Math.sqrt(vRefund.reduce((s, x) => s + x * x, 0));
  if (Math.abs(norm - 1) > 0.01) throw new Error(`Expected normalized vector, got norm ${norm}`);
  if (cosineSimilarity(vRefund, vReturn) <= cosineSimilarity(vRefund, vBanana)) {
    throw new Error('Semantic similarity check failed');
  }
  if (cosineSimilarity(vRefund, vRefund2) < 0.9999) {
    throw new Error('Determinism check failed');
  }
  console.log('SMOKE OK: MiniLM embeddings verified (384-dim, normalized, deterministic)');

  // 2. Gemini check (text + JSON + functionCall)
  const okReply = await generateText('Reply with the single word OK');
  if (!okReply) throw new Error('Gemini returned empty reply');

  const jsonRes = await generateStructuredJson(
    'Return JSON: { "status": "ok" }',
    z.object({ status: z.string() }),
  );
  if (!jsonRes.status) throw new Error('Gemini JSON mode check failed');

  const fnTurn = await runAgentTurn({
    systemInstruction: 'Always call get_ping immediately.',
    messages: [{ role: 'user', parts: [{ text: 'Ping now' }] }],
    tools: [
      {
        name: 'get_ping',
        description: 'Returns pong',
        parameters: { type: 'OBJECT', properties: {} },
      },
    ],
  });
  if (fnTurn.functionCalls.length === 0) {
    throw new Error('Gemini functionCall check failed');
  }
  console.log('SMOKE OK: Gemini text, JSON mode, and functionCall verified');

  // 3. MongoDB Atlas check
  await mongoose.connect(env.MONGODB_URI, env.MONGODB_DB_NAME ? { dbName: env.MONGODB_DB_NAME } : undefined);
  try {
    const col = mongoose.connection.collection('_smoke');
    const insertRes = await col.insertOne({ ok: true, ts: new Date() });
    const found = await col.findOne({ _id: insertRes.insertedId });
    if (!found) throw new Error('MongoDB _smoke write/read check failed');
    await col.deleteOne({ _id: insertRes.insertedId });
    console.log('SMOKE OK: MongoDB Atlas write/read/delete verified');
  } finally {
    await mongoose.disconnect();
  }

  // 4. Optional Drive folder check if DEMO_DRIVE_FOLDER_ID is provided
  const demoFolderId = process.env.DEMO_DRIVE_FOLDER_ID;
  if (!demoFolderId) {
    throw new Error('Missing DEMO_DRIVE_FOLDER_ID in .env for Google Drive smoke test');
  }
  const files = await listSupportedFiles(demoFolderId);
  if (files.length === 0) {
    throw new Error(`Demo Drive folder ${demoFolderId} has 0 supported Docs/PDFs`);
  }
  const docFile = files.find((f) => f.mimeType === 'application/vnd.google-apps.document');
  if (docFile) {
    const text = await exportGoogleDocText(docFile.id);
    if (!text.trim()) throw new Error('Exported Google Doc was empty');
  }
  console.log(`SMOKE OK: Google Drive verified (${files.length} supported files)`);
}

main().catch((err) => {
  console.error('SMOKE FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
