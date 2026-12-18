# AGENTS.md — AceVector LMS ("Drive → Learning")

Instructions for the coding agent. Read this fully before writing code, and re-read the relevant section before starting each feature.
Field-level data models, routes, prompts and formulas live in `docs/SPEC.md`. If the two files disagree: this file wins on rules, `docs/SPEC.md` wins on field names and routes.

---

## 1. What we are building

An LMS prototype for AceVector's "AI and People Innovation Intern" round 1.

- **Admins** connect a Google Drive folder. Webinar docs are fetched, summarised by Gemini (English + Hinglish), turned into a 5-question quiz, chunked, embedded and published to a **Library**.
- **Every learner** can read every webinar in the Library and **ask questions** over all of them (RAG + a bounded tool-calling agent), regardless of which courses they are enrolled in.
- **Admins** bundle webinars into **Courses**, **enroll** learners (optional due date), and see **quiz performance** per learner and per course.
- Learners take each webinar's quiz **inside an enrolled course**; attempts feed the admin analytics.

Priorities, in order: **(1) fully working end to end, (2) few features, (3) fast to build, (4) looks clean.**

"Fully working" means: real Google Drive, real Gemini, real local embeddings, real MongoDB Atlas. No hard-coded demo data, no stubbed integrations, no fake success messages in production code paths.

---

## 2. Tech stack (fixed — do not substitute)

| Layer | Choice | Rules |
|---|---|---|
| Language | **TypeScript** on client AND server | `strict: true`. No `any` without a one-line justification comment. |
| Server | **Node.js + Express** | ESM. Routes → services → models. Zod validation on every request. |
| Client | **Vite + React + Tailwind CSS** | Tailwind utilities only; no UI kit. Every page has loading, empty and error states. |
| Database | **MongoDB Atlas via Mongoose** | Schemas in `server/src/models`. Define indexes in the schema. |
| LLM | **Google Gemini** — model name from env `GEMINI_MODEL`, default `gemini-3.5-flash-lite` | `gemini-2.5-flash` is retired for new keys: never use it. SDK: `@google/genai`. Check the installed SDK's types for current call signatures; do not guess from memory. |
| Embeddings | **Hugging Face `Xenova/all-MiniLM-L6-v2`**, 384-dim, **local ONNX** via `@huggingface/transformers` | Mean pooling + normalize. Cache in `./.model-cache` (set `env.cacheDir` explicitly to an absolute path from repo root). Load once as a singleton. |
| Vector search | Atlas `$vectorSearch` on `Chunk.embedding` (384, cosine) | Fallback: in-process cosine similarity if the index is missing or errors. |
| Hosting | **Render**, one web service defined by `render.yaml` (Blueprint) | Express serves the built client. Secrets use `sync: false`. |
| Other libs (allowed) | `googleapis`, `pdf-parse`, `zod`, `jsonwebtoken`, `bcryptjs`, `helmet`, `express-rate-limit`, `node-cron`, `pino`, `react-router-dom`, `react-markdown`, `tsx`, `tsup` | Test libs in section 9. |

**Do not add:** LangChain, LlamaIndex, Python services, another vector DB, another ORM, Redux, a component library. The RAG pipeline and the agent loop are hand-written so they are explainable in an interview.

**Single-wrapper rule** (this is what makes testing possible):
- Only `services/ai/gemini.ts` imports `@google/genai`.
- Only `services/rag/embedder.ts` imports `@huggingface/transformers`.
- Only `services/drive/client.ts` imports `googleapis`.
Everything else depends on these wrappers. Tests mock these three modules and nothing else.
- In `embedder.ts`, serialize inference calls (mutex/queue) and resolve `TRANSFORMERS_CACHE` relative to the monorepo root so 512 MB Render instances do not OOM or miss the pre-warmed cache.

---

## 3. Repo layout

```
acevector-lms/
├─ package.json            # npm workspaces: shared, server, client
├─ render.yaml  .env.example  .gitignore  README.md  AGENTS.md
├─ docs/  SPEC.md  demo-docs/
├─ shared/src/             # types + zod schemas only
├─ server/
│  ├─ scripts/             # seed.ts, seedDemo.ts, warmModel.ts, createVectorIndex.ts
│  ├─ src/                 # config, models, routes (+ routes/admin), middleware,
│  │                       # services/{drive,ai,rag,agent,pipeline,analytics}, utils
│  └─ test/                # unit + integration (Vitest, Supertest)
├─ client/src/             # api, auth, pages/{learner,admin}, components, hooks
├─ client/test/            # component tests
└─ e2e/                    # Playwright specs
```

The workspace layout follows Section 3 and the module names in `docs/SPEC.md` (single-service Express serving `client/dist`, with optional `CLIENT_ORIGIN` CORS support if a frontend is hosted separately on Vercel).

---

## 4. Commands (root `package.json` scripts)

| Command | Purpose |
|---|---|
| `npm run dev` | server (`tsx watch`) + client (`vite`) together |
| `npm run build` | shared → server (`tsup`) → client (`vite build`) |
| `npm start` | run built server; it serves `client/dist` with SPA fallback for non-`/api` routes |
| `npm run typecheck` | `tsc --noEmit` in every workspace |
| `npm run lint` | ESLint, including `no-explicit-any` as a warning |
| `npm test` | hermetic tests: no network, no real credentials |
| `npm run test:smoke` | live checks of each technology using real `.env` credentials (section 8) |
| `npm run test:e2e` | Playwright against local dev with real services |
| `npm run verify` | typecheck + lint + test + build |
| `npm run seed` | create the admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` and one learner |
| `npm run seed:demo` | clearly labelled demo learners, a demo course and sample attempts so analytics are not empty |
| `npm run warm-model` | download the embedding model into `./.model-cache` |
| `npm run create-vector-index` | create the Atlas vector index |

---

## 5. Non-negotiable rules

### Security
1. **Never commit or print secrets.** `.env*` is gitignored; `.env.example` has names only. Never log keys, tokens, password hashes or the Mongo URI.
2. Validate env with zod at boot; fail fast with a clear message listing missing names.
3. Google credentials come from `GOOGLE_SERVICE_ACCOUNT_B64` (base64 of the JSON). Never write the JSON to the repo.
4. Passwords: `bcryptjs`. Auth: JWT. **Roles are enforced on the server.** Self-registration always creates a `learner`; a `role` field in the body is ignored.
5. **Quiz answer keys (`answerIndex`, `explanation`) never leave the server before grading.**
6. Rate-limit `/api/auth/*` and `/api/chat`. Use `helmet`. Production error responses never include stack traces.
7. Learner identity for any data access comes from the JWT. Never from the request body or from model output.

### Code quality
8. Error shape: `{ "error": { "code": "STRING_CODE", "message": "human readable" } }` via one `AppError` class and one error middleware.
9. Constants live in `server/src/config/constants.ts` (values in SPEC section 2). No magic numbers elsewhere.
10. No dead code, no commented-out blocks, no TODOs left behind. If something is not built, say so in the report (section 11).
11. Production code must not contain mock or sample data. Test fixtures live under `test/` only.

### AI
12. Prompts live in `services/ai/prompts/`. Temperature low (≤ 0.3) for summaries and quizzes.
13. Every structured LLM output is validated with zod. On invalid JSON: one repair retry, then fail that step with a clear error.
14. Summaries and quizzes must use **only** the source document. Answers in Ask must use **only** retrieved chunks.
15. Gemini wrapper: request timeout, retry on 429/503 with backoff (max 2), never retry on 4xx validation errors.

### Agent (the "bounded tool-calling agent")
16. Hard limits from constants: `AGENT_MAX_TOOL_CALLS = 4`, `AGENT_TIMEOUT_MS = 25000`.
17. Tool allowlist in `toolRegistry.ts`. Unknown tool name → rejected and reported to the model, not executed.
18. Tool args validated with zod. All tools are **read-only**. User identity is injected by the server.
19. After the call limit, force a final answer with tools disabled.
20. Every answer returns a trace: `toolCalls: [{ name, ms }]` (no sensitive args) and `citations`.
21. For training-content queries (`search_knowledge_base`), if retrieval finds nothing above `RAG_MIN_SCORE` (or the model declines based on retrieved context), answer exactly: "I couldn't find that in the training material." and return `citations: []`. Do not override `get_my_courses` or `recommend_next` answers with this fallback.

### Pipeline
22. Idempotent: skip a file when `driveFileId` + `driveModifiedTime` + `contentHash` are unchanged.
23. Process files sequentially; wrap each file in its own try/catch; one failure never stops the run.
24. One sync per source at a time (return 409 if already running).
25. Log every step to `SyncRun.steps` with `ms` and `error`.

---

## 6. Constants

See `docs/SPEC.md` section 2. Names: `PASS_MARK`, `AT_RISK_AVG`, `QUIZ_QUESTIONS`, `CHUNK_CHARS`, `CHUNK_OVERLAP`, `RAG_TOP_K`, `RAG_MIN_SCORE`, `AGENT_MAX_TOOL_CALLS`, `AGENT_TIMEOUT_MS`, `SYNC_INTERVAL_MIN`, `MAX_DOC_CHARS`, `MAP_REDUCE_THRESHOLD_CHARS`, `WEAK_TOPIC_MIN_ANSWERS`, `WEAK_TOPIC_WRONG_RATE`.

---

## 7. Features, acceptance criteria and tests

Build in the order of section 11. A feature is done only when **all** its tests pass and its acceptance criteria are checked by running the app.
Test layers: **U** = unit, **I** = integration (Supertest + in-memory Mongo, wrappers mocked), **C** = client component test, **S** = live smoke, **E** = Playwright.

### F1 — Auth and roles
**Accept:** register creates a learner only; login returns a JWT; `/api/auth/me` returns the user; learners get 403 on admin routes; no token gets 401; passwords are hashed.
**Tests**
- U: stored `passwordHash` ≠ plaintext and verifies with bcrypt.
- I: register → login → me works end to end.
- I: register with `role: "admin"` in the body still yields `learner`.
- I: learner calling `GET /api/admin/learners` → 403; no token → 401; duplicate email → 409.
- C: `ProtectedRoute` redirects unauthenticated users to login; nav items differ by role.

### F2 — Drive sources (admin)
**Accept:** admin adds a source by folder ID; an unshared or invalid folder returns a clear message naming the service-account email to share with; sources can be listed and deleted; "Sync now" returns a run ID immediately and runs in the background.
**Tests**
- I (Drive wrapper mocked): add source OK; duplicate folder → 409; inaccessible folder → 422 with the share-with message; `POST .../sync` → 202 + `runId`; learner → 403.
- S: with the real service account, list the demo folder and get ≥ 1 file.

### F3 — Ingestion pipeline
**Accept:** each Doc/PDF becomes a published `Webinar` with English + Hinglish summary, takeaways, tags, a 5-question quiz and chunks with 384-dim embeddings; unchanged files are skipped; a changed file is reprocessed and its old chunks replaced; one bad file does not stop the others; every step is logged in `SyncRun`.
**Tests**
- U: `extractText` normalises whitespace and caps at `MAX_DOC_CHARS`; `chunker` respects size and overlap and never emits empty chunks; zod schemas reject malformed Gemini JSON; map-reduce summarisation triggers on long text.
- I (Drive + Gemini + embedder mocked): first sync → N webinars `published`; second sync with same `modifiedTime` → 0 processed, N skipped; modified content → old chunk IDs gone, new ones present.
- I: one file throws → run status `partial`, other files published; empty document → `failed` with `EMPTY_DOCUMENT`; quiz generation fails → webinar published with a "no quiz" flag; second concurrent sync → 409.
- S: sync the real demo folder; every webinar has a non-empty summary, 5 quiz questions and chunks with length-384 embeddings.

### F4 — Library and webinar detail
**Accept:** every logged-in user sees published webinars; search and tag filter work; detail shows summary, takeaways, tags, Drive link, and an English/Hinglish toggle; failed or processing webinars are hidden from learners.
**Tests**
- I: learner list excludes `failed`/`processing`; search by title works; `?lang=hi` returns the Hinglish fields.
- I: **no response from library routes ever contains `answerIndex`.**
- C: `LanguageToggle` switches the displayed text; empty and error states render.

### F5 — Ask (RAG)
**Accept:** answers are grounded in retrieved chunks and carry ≥ 1 citation linking to the webinar; an out-of-scope question returns the fallback sentence with no citations; every logged-in user can query all webinars; the endpoint is rate-limited.
**Tests**
- U: retriever returns top-K sorted by score and drops results below `RAG_MIN_SCORE`; vector store falls back to cosine when `$vectorSearch` throws.
- I (Gemini + embedder mocked): known question → citations non-empty and point at the right webinar; nonsense question → fallback text and empty citations; no token → 401; over the rate limit → 429.
- S: ask a question whose answer is a planted fact (section 10); the answer contains the fact and cites the right webinar.
- E: learner asks a question in the UI and sees an answer with a clickable citation chip.

### F6 — Agent tools
**Accept:** the agent can call `search_knowledge_base`, `get_webinar`, `get_my_courses`, `recommend_next`; it never exceeds the limits in rule 16; "What should I study next?" uses the course tools; one learner can never see another learner's data.
**Tests**
- U: unknown tool name is rejected; bad args are rejected by zod; a stub model that always asks for a tool stops after `AGENT_MAX_TOOL_CALLS` and still returns a final answer; the timeout aborts a hanging model.
- U: `get_my_courses` ignores any `userId` the model passes and uses the context user.
- I: learner A's tool results never contain learner B's data.
- S: "What should I study next?" returns a trace containing `get_my_courses` or `recommend_next`.

### F7 — Courses (admin)
**Accept:** admin creates, edits and deletes courses; adds and reorders webinars from the Library; only webinars that have a quiz can be added; learners cannot manage courses.
**Tests**
- I: create → add webinars → reorder persists; add a webinar without a quiz → 422; delete behaves per SPEC (removes its enrollments); learner → 403.
- C: `CourseEditor` reorders items and shows the "no quiz" webinars as disabled.

### F8 — Enrollment
**Accept:** admin enrolls one or many learners with an optional due date; duplicates are ignored; admin can unenroll; My Courses shows only enrolled courses; a non-enrolled learner gets 403 on the course page and its quizzes, but can still use Library and Ask.
**Tests**
- I: enroll 3 users → 3 enrollments; enroll again → still 3 (unique index); not enrolled → 403 on `GET /api/courses/:id` and quiz routes; enrolled → 200; unenroll → 403 again; due date stored.
- I: a non-enrolled learner can still `GET /api/webinars` and `POST /api/chat`.

### F9 — Quizzes and attempts
**Accept:** the learner receives questions without answers; submitting returns a server-graded result with per-question correctness and explanations; `passed` is true when score ≥ `PASS_MARK`; retakes are allowed and every attempt is stored with per-question `topic`; invalid submissions are rejected.
**Tests**
- U: grading table — 5/5 = 100, 0/5 = 0, 3/5 = 60 passes (boundary), 2/5 = 40 fails.
- I: `GET` quiz has no `answerIndex`; `POST` attempt stores answers with topic; missing answers or index outside 0–3 → 422; not enrolled → 403; webinar not in that course → 404; two attempts → two documents.
- C: `QuizRunner` blocks submit until all questions are answered and shows explanations after grading.

### F10 — Learner views
**Accept:** My Courses shows progress bars and due dates; CourseView lists webinars in order with status (not started / attempted / passed + best score); My Performance shows average score, per-course progress, weak topics and attempt history.
**Tests**
- I: `/api/me/courses` and `/api/me/performance` numbers equal hand-computed values from a fixed fixture.
- C: progress bar and status badges render the right state.

### F11 — Admin: learner performance
**Accept:** the Learners table shows name, courses enrolled, completion %, average score, last active and status; filters by course and status work; Learner detail shows per-course progress, every attempt, and weak topics; status rules follow SPEC section 9.
**Tests**
- U (fixture data): average uses best score per webinar; weak topics need ≥ 3 answers and ≥ 40% wrong; `atRisk` triggers for overdue-and-incomplete and for low average with ≥ 2 attempted webinars.
- I: seeded fixture → `/api/admin/learners` and `/api/admin/learners/:id` return the expected values; learner → 403.
- E: admin opens Learners and sees the score of an attempt a learner just submitted.

### F12 — Admin: course analytics and CSV
**Accept:** per course: enrolled, started, completed, completion rate, average score; per webinar: attempts, average, pass rate; hardest questions; CSV export downloads with correct values; empty data never shows `NaN` or crashes.
**Tests**
- U: empty dataset → zeros not `NaN`; hardest questions need ≥ 3 answers.
- I: CSV has `text/csv`, the header row, one row per enrollment, and correctly escapes commas and quotes.
- C: `StatCard` and `DataTable` render their empty state.

### F13 — Deploy and health
**Accept:** `/healthz` returns 200 with DB status and embedder-ready flag; one service serves API + client with SPA fallback; the build works from a clean clone; the embedding model is preloaded at build time; secrets only via env.
**Tests**
- Clean clone → `npm ci --include=dev && npm run build && npm run warm-model` succeeds.
- `npm start`, then: `/healthz` → 200; `/` and `/library` → HTML 200; `/api/unknown` → JSON 404.
- `render.yaml`: parses, has the build/start commands and `healthCheckPath`, and every secret uses `sync: false`.
- Secret scan (gitleaks or `git grep` for key patterns) finds nothing in the working tree or history.

---

## 8. Stack verification (one live smoke test per technology)

Run with `npm run test:smoke`. These use real credentials from `.env` and are never skipped silently: if a credential is missing the test **fails with a message naming it**.

| Technology | What the smoke test proves |
|---|---|
| TypeScript | `npm run typecheck` passes in all workspaces; lint reports no `no-explicit-any` errors |
| Express | Boot the app, `GET /healthz` → 200; unknown API route → JSON 404; error middleware hides stack traces when `NODE_ENV=production` |
| Vite + React | `npm run build -w client` succeeds and produces `client/dist/index.html`; `App` renders without throwing |
| Tailwind CSS | Built CSS in `client/dist/assets` contains utility classes used by the app (e.g. grep a known class); `content` globs cover `client/src` |
| MongoDB Atlas + Mongoose | Connect with `MONGODB_URI`; write, read and delete a doc in a `_smoke` collection; unique indexes exist (`Webinar.driveFileId`, `Enrollment` userId+courseId) |
| Atlas Vector Search | Insert 3 chunks with known vectors, run `$vectorSearch`, nearest result is correct. If the index is not ready, report `FALLBACK` and verify the cosine fallback returns the same winner |
| Gemini | Call `GEMINI_MODEL` with "Reply with the single word OK" → non-empty; JSON mode returns output that passes the zod schema; a trivial function declaration yields a `functionCall` |
| MiniLM embeddings | Output length is 384; vectors are normalised (norm ≈ 1 ± 0.001); cosine("refund policy", "return window") > cosine("refund policy", "banana smoothie"); same input twice → identical vector |
| Google Drive API | Authenticate with the service account, list the demo folder, export one Google Doc as `text/plain` |
| JWT + bcrypt | Covered by F1; sign/verify round-trip rejects a tampered token |
| Render | After deploy, run the demo checklist (section 12) against the deployed URL; `/healthz` shows `embedderReady: true` |

---

## 9. Test tooling and policy

- **Vitest** for server and client; **Supertest** for Express routes; **mongodb-memory-server** for hermetic DB tests; **React Testing Library** for components; **Playwright** for E2E.
- `npm test` must run with **no network and no credentials**. It may mock only the three wrapper modules from section 2.
- E2E and smoke tests use **real services** (they are what proves it works). Run them before every demo.
- Playwright specs (3 is enough):
  1. `learner.spec.ts` — login → Library → open a webinar → toggle Hinglish → Ask → see answer with citation.
  2. `admin.spec.ts` — login as admin → add source → Sync now → see run log complete → create course → enroll a learner.
  3. `journey.spec.ts` — the learner from step 2 opens the course, passes a quiz → admin sees the score in Learners and in Course analytics.
- If your environment has a browser tool, use it to walk the checklist in section 12 and attach screenshots to your report.

---

## 10. Demo data (fictional, planted facts)

Create 4 Markdown files in `docs/demo-docs/` that the user will paste into Google Docs in the shared Drive folder. Label each "Fictional training content for demo purposes" — **do not present them as real Snapdeal or Unicommerce policy.**

| Doc | Planted fact (tests assert these) |
|---|---|
| Returns and RTO handling | "The return window for standard items is 7 days from delivery." |
| Catalogue quality basics | "Every listing needs at least 3 images." |
| Courier allocation | "Orders above Rs. 2,000 ship with priority couriers." |
| Seller onboarding webinar transcript | "KYC verification takes 2 working days." |

Each doc: 600–1,200 words, with headings, so summaries, quizzes and chunking behave realistically. Also write `docs/demo-docs/FACTS.md` listing the facts above so tests can import them.

---

## 11. Workflow and reporting

**Order of work (vertical slices — each must be demoable before the next starts):**
1. Scaffold + auth + roles + seed + layout (F1, F13 skeleton)
2. Drive source → sync → ingestion → Library (F2, F3, F4)
3. Ask: RAG first, then agent tools (F5, F6)
4. Quizzes and attempts (F9)
5. Courses and enrollment (F7, F8, F10)
6. Admin performance, analytics, CSV (F11, F12)
7. Hinglish polish, demo seed, README, deploy, final checklist (F13)

**After every slice:** `npm run verify`, then `npm run test:smoke` for the integrations that slice touched, then commit.

**Honesty rules:**
- Never say a feature works unless you ran it. If you could not run something (missing credential, service down), **stop and say so**. Do not mock it to get past it.
- Each report ends with two lists: **Verified** (with the command and result) and **Not verified** (with the reason).
- If a requirement here is impossible or conflicts with a library's real behaviour, say so and propose the smallest change. Do not silently deviate.

---

## 12. Final demo checklist (run on the deployed URL)

1. `/healthz` is 200 and `embedderReady` is true.
2. Log in as admin; add the demo Drive folder as a source.
3. Click **Sync now**; the run log shows each file move through fetch → extract → summarise → quiz → embed → publish.
4. Open the Library as a learner who is **not** enrolled anywhere: all 4 webinars are visible with summaries.
5. Toggle English/Hinglish on a webinar.
6. Ask "How long is the return window?" → answer says 7 days, with a citation to the Returns webinar.
7. Ask an unrelated question → "I couldn't find that in the training material."
8. As admin, create a course from 2 webinars and enroll the learner with a due date.
9. As the learner, open My Courses, take a quiz, fail it, retake it and pass; see explanations.
10. Ask "What should I study next?" → the trace shows a course tool call.
11. As admin, open Learners: the score, progress, weak topics and status are correct. Open Course analytics and download the CSV.
12. Edit one Drive doc, **Sync now** again: only that webinar is reprocessed.

---

## 13. Definition of done (per feature)

- Acceptance criteria checked by running the app.
- All tests for that feature pass; `npm run verify` is green.
- No secrets in the diff; no new `any` without justification.
- Loading, empty and error states exist on every new screen.
- README updated if setup steps changed.
