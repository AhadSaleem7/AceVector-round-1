# Project Status — AceVector LMS ("Drive → Learning")

> **Purpose:** Living handoff & progress tracker for any developer or IDE coding agent working in this repository. **Update this file after every meaningful change** (file edits, slice completion, test runs, architectural decisions, or blockers).

---

## 1. Current State

- **Phase:** Full Project Implemented & Live-Verified (MongoDB Atlas, Gemini, MiniLM, Production Server)
- **Last Updated:** 2026-12-18
- **Repository Status:**
  - All features F1–F13 implemented across `shared`, `server`, `client`, `docs/demo-docs`, scripts, and tests.
  - `.env` configured locally (gitignored) with real MongoDB Atlas (`peoplepulse`), Gemini (`gemini-3.5-flash-lite`), and base64-encoded Google Service Account (`GOOGLE_SERVICE_ACCOUNT_B64`).
  - Atlas Vector Search index `chunk_embedding_idx` created on `peoplepulse.chunks`.
  - Initial users seeded via `npm run seed`.
  - Ready to push to GitHub and deploy to **Render** (Blueprint via `render.yaml`) or **Render (backend) + Vercel (frontend)**.

---

## 2. Recent Optimization Notes

- **Lean Google Drive TypeScript Import:** `server/src/services/drive/client.ts` imports `googleapis/build/src/apis/drive/index.js` instead of the root `googleapis` barrel (which loads 300+ unused API declaration files and caused `tsc` Zone OOM). This keeps `npm run typecheck` fast and low-memory on both local machines and Render.
- **Atlas `MONGODB_DB_NAME` Support:** `server/src/config/env.ts`, `server.ts`, and operational scripts (`seed.ts`, `seedDemo.ts`, `createVectorIndex.ts`, `smoke.ts`) support `MONGODB_DB_NAME` (`peoplepulse`).
- **Auto Collection Creation for Vector Index:** `server/scripts/createVectorIndex.ts` ensures `chunks` collection exists before calling `createSearchIndex`.

---

## 3. Latest Verification Results (2026-12-18)

- `npm run verify` (`TEMP=A:\Temp`, `MONGOMS_DOWNLOAD_DIR=A:\.mongo-bin`): **PASS (exit 0)**
  - `npm run typecheck` (`shared`, `server`, `client`): **PASS**
  - `npm run lint` (`eslint .`): **PASS** (0 errors, 0 warnings)
  - `npm run test -w server`: **PASS** (5 files, 26/26 tests)
  - `npm run test -w client`: **PASS** (2 files, 7/7 tests)
  - `npm run build` (`shared` `tsc`, `server` `tsup` → `dist/server.js`, `client` `vite build`): **PASS**
- `npm run warm-model`: **PASS** (`Xenova/all-MiniLM-L6-v2` cached locally)
- `npm run create-vector-index`: **PASS** (`chunk_embedding_idx` created on `peoplepulse.chunks`)
- `npm run seed`: **PASS** (created initial admin and demo learner)
- `npm run test:smoke`: **PARTIAL PASS / STOPPED ON DRIVE FOLDER ID**
  - MiniLM embeddings (384-dim, normalized, semantic similarity, deterministic): **PASS**
  - Gemini (`gemini-3.5-flash-lite` text, JSON mode, `functionCall`): **PASS**
  - MongoDB Atlas (`peoplepulse` write/read/delete): **PASS**
  - Google Drive folder list/export: **FAILED / NOT RUN** (`Missing DEMO_DRIVE_FOLDER_ID in .env for Google Drive smoke test` — needs a shared Drive folder ID)
- Production `node server/dist/server.js` smoke check: **PASS**
  - `GET /healthz` → `200 {"ok":true,"db":"up","embedderReady":true}`
  - `GET /` & `GET /library` → `200 text/html` (`<div id="root">`)
  - `GET /api/unknown` → `404 {"error":{"code":"NOT_FOUND","message":"API route not found"}}`
- Playwright E2E (`e2e/`): **NOT CREATED / NOT RUN** (awaiting `DEMO_DRIVE_FOLDER_ID`).

---

## 4. Change Log

- **2026-12-18 (1):** Initialized `status.md` after auditing `AGENTS.md` and `SPEC.md`.
- **2026-12-18 (2):** Moved `SPEC.md` → `docs/SPEC.md`, fixed spec/architecture discrepancies, completed Slice 1.
- **2026-12-18 (3):** Implemented Slices 2–7 and passed full `npm run verify` (33/33 tests).
- **2026-12-18 (4):** Configured gitignored `.env`, added `MONGODB_DB_NAME` support, switched Drive import to `googleapis/build/src/apis/drive/index.js`, warmed MiniLM, created Atlas vector index `chunk_embedding_idx`, seeded initial users, verified Gemini/MongoDB/MiniLM live smoke tests, verified production `dist/server.js` endpoints, and re-passed `npm run verify`.
- **2026-12-18 (5):** Generated 4 upload-ready PDFs in `docs/demo-docs/upload-ready/` and verified text extraction with `pdf-parse`.
- **2026-12-18 (7):** Updated root `vercel.json` to frontend-only Vite config (`installCommand`, `buildCommand`, `outputDirectory: client/dist`, SPA rewrites) and updated `render.yaml` (`rm -f package-lock.json && npm install --include=dev ...`) to avoid Windows-generated `package-lock.json` missing Linux Rollup optional dependencies (`npm/cli#4828`).
