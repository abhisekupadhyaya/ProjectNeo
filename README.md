# Video Editing Agent — application

This directory is the **Next.js** implementation (App Router, API routes, UI, and `lib/`).

## UI

- `/` redirects to `/projects`
- `/projects` — project list (newest first)
- `/projects/new` — model + dimension + brief composer; creates project and starts a run
- `/projects/[id]` — run/review: controls, SSE-backed live trace, asset grid, final video when available

## HTTP API

| Method | Path | Purpose |
|--------|------|---------|
| GET/POST | `/api/projects` | List / create projects |
| GET/PATCH/DELETE | `/api/projects/[id]` | Project detail (GET runs interrupt cleanup), update, delete |
| GET | `/api/projects/[id]/assets` | List assets (`?type=image` or `video`) |
| POST/DELETE | `/api/projects/[id]/control` | Set/clear `pauseRequested` / `stopRequested` |
| POST | `/api/run` | Body: `{ "projectId", "action": "start"\|"pause"\|"stop"\|"resume" }` |
| GET | `/api/events/[projectId]` | SSE: steps, trace/project status, asset ids, heartbeats |
| GET | `/api/trace/[projectId]` | Full trace JSON |
| GET | `/api/models` | Models + optional `?imageModelId=&videoModelId=` for dimension intersection |
| GET | `/api/assets/[id]` | Asset metadata |
| GET | `/api/assets/[id]/media` | Stream media (Range supported) |
| GET | `/api/media/[...path]` | Path-validated files under `DATA_DIR/media/` (e.g. thumbnails) |

Runtime uses a **process singleton** ([`lib/server/app-singleton.ts`](lib/server/app-singleton.ts)) so API routes and the agent share the same JSON stores and `AgentRunner`. Queue file: `DATA_DIR/execution-queue.json`.

## Agent runner

- **`AgentRunner`** ([`lib/agent/runner.ts`](lib/agent/runner.ts)) — trace replay, Gemini turns, tools, iteration nudges, deterministic trace compression, SSE hooks.
- **`dispatchRunAction`** ([`lib/agent/agent-runtime.ts`](lib/agent/agent-runtime.ts)) — serialized start/pause/stop/resume, abort wiring, queue drain.
- **System prompt** — [`config/prompts/agent-system.md`](config/prompts/agent-system.md)
- **Quality rubric** (optional) — [`config/rubric/quality-rubric.md`](config/rubric/quality-rubric.md), appended to the system instruction when present.

## Setup and scripts

```bash
npm install
npm run dev      # development server
npm run build    # production build
npm run start    # serve production build
npm test         # Vitest
npm run lint     # ESLint
```

## Environment variables

| Variable | Required | Purpose |
|----------|----------|---------|
| `GEMINI_API_KEY` | For LLM calls | Google Generative AI |
| `REPLICATE_API_TOKEN` | For image/video generation via Replicate | Replicate API |
| `DATA_DIR` | No | Filesystem root for projects, traces, assets, media, and `execution-queue.json`. Default: `./data` under cwd. |
| `CONFIG_DIR` | No | Config root for models (`models/`), rubric (`rubric/`), etc. Default: `./config` under cwd. |

Local data under `DATA_DIR` is gitignored and should not be committed.

## Layout

- `app/` — UI routes and API handlers
- `components/` — shell and UI primitives
- `lib/` — stores, queue, runtime bus, models, Replicate, media/FFmpeg, LLM, agent
- `tests/lib/` — Vitest
- `config/models/` — model registry JSON
- `config/prompts/` — agent system prompt
- `config/rubric/` — optional quality rubric markdown
