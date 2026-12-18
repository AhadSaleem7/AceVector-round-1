# AceVector LMS ("Drive → Learning")

An LMS prototype connecting Google Drive training docs to a Gemini-powered ingestion pipeline, bilingual (English + Hinglish) Library, local-ONNX + MongoDB Atlas RAG assistant, bounded tool-calling agent, and course/quiz analytics.

See [docs/SPEC.md](docs/SPEC.md), [AGENTS.md](AGENTS.md), and [status.md](status.md).

## Quick Start (Local)

1. Copy `.env.example` to `.env` and fill in your credentials (`MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `GOOGLE_SERVICE_ACCOUNT_B64`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Seed the initial admin and demo learner:
   ```bash
   npm run seed
   ```
4. Start client + server together:
   ```bash
   npm run dev
   ```
5. Run verification (`typecheck + lint + test + build`):
   ```bash
   npm run verify
   ```

## Deployment

### Option A: Single-Service Render Blueprint (Recommended — fastest & zero CORS issues)
Use [render.yaml](render.yaml): Express builds and serves `client/dist` alongside `/api/*` and `/healthz`.
- Set `NODE_OPTIONS=--max-old-space-size=256` (already configured in `render.yaml`) for 512 MB free-tier stability.
- Add secrets (`MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `GOOGLE_SERVICE_ACCOUNT_B64`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`) in Render Dashboard.

### Option B: Backend on Render + Frontend on Vercel
- Deploy the repo on Render with [render.yaml](render.yaml) (or Root Directory `.`) and set `CLIENT_ORIGIN=https://your-app.vercel.app`.
- Deploy `client/` on Vercel with:
  - Build command: `npm run build -w shared && npm run build -w client` (from repo root)
  - Output directory: `client/dist`
  - Environment variable: `VITE_API_URL=https://your-render-service.onrender.com`
