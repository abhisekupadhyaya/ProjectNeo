# Product Requirements Document — ProjectNeo

**Status:** Draft  
**Date:** 2026-04-01  
**Product:** Video Editing Agent (ProjectNeo)

---

## 1. Overview

ProjectNeo is an autonomous AI video editing agent. Users provide a natural-language scene brief and select quality criteria; the system takes it from there — generating images, animating them into clips, evaluating each result against the brief, and composing a final video without manual intervention.


---

## 2. Problem Statement

Creating video content from scratch requires coordinating multiple specialized tools: text-to-image generation, image-to-video animation, video trimming, clip assembly, and quality review. This process is slow, manual, and requires expertise across disciplines. ProjectNeo replaces that manual loop with an autonomous agent that makes and evaluates creative decisions end-to-end.

---

## 3. Goals

- Reduce round-trips between generation, review, and editing to zero user steps after project creation.
- Surface quality controls (subject match, composition, style, action continuity, motion quality) as first-class user choices, not post-hoc filters.
- Provide transparent real-time visibility into what the agent is doing and why.


---

## 4. Users

**Primary:** Creators, marketers, and product teams who need short-form video content and can describe a scene in writing but lack video production skills.

**Secondary:** Developers evaluating agentic AI pipelines for creative automation use cases.

---

## 6. User Stories

| # | As a... | I want to... | So that... |
|---|---------|--------------|------------|
| 1 | Creator | Describe a scene in plain English and get back a composed video | I don't need to operate generation tools manually |
| 2 | Creator | Choose how strictly the agent evaluates subject match, composition, and motion | The output matches my creative intent, not just a generic interpretation |
| 3 | Creator | Watch what the agent is doing in real time | I understand its decisions and can intervene if needed |
| 4 | Creator | Pause or stop a run mid-execution | I can abort when the direction is clearly wrong before wasting generation credits |
| 5 | Creator | Review all generated images and video clips alongside the final output | I have full visibility into what was produced and kept |
| 6 | Developer | Configure models, prompts, and quality rubric via config files | I can adapt the agent's behaviour without touching application code |

---

## 7. Features

### 7.1 Project Creation

- User inputs: project name, scene brief (text), image model, video model, quality dimension levels.
- Model selector fetches available models from the registry and computes dimension intersections (only surfaces options supported by both selected models).
- On submit, project is persisted and execution is queued immediately.

### 7.2 Autonomous Agent Loop

The agent runs a turn-based loop driven by a Gemini LLM with access to 7 tools:

| Tool | Purpose |
|------|---------|
| `generate_image` | Text-to-image |
| `generate_video` | Image-to-video |
| `read_image` | Load and inspect a generated image (required after every `generate_image`) |
| `read_video` | Load and inspect a generated video clip (required after every `generate_video`) |
| `trim_video` | Cut a clip to a time range |
| `append_videos` | Concatenate clips into a composite |
| `extract_frame` | Pull a still from a video for re-use as an input frame |

**Agent rules:**
- One tool call per turn.
- Must read each asset immediately after generation before proceeding.
- Evaluates every asset against the user's selected quality dimensions and the quality rubric before deciding to keep, edit, or regenerate.
- Loop terminates when the agent returns a final summary with no tool call; the last `append_videos` output becomes the canonical final video.

### 7.3 Quality Dimensions

Users select a strictness level for each dimension at project creation:

| Dimension | Levels |
|-----------|--------|
| Subject match | Strict / Moderate / Loose |
| Composition | Strict / Moderate |
| Style | Strict / Loose |
| Action continuity | Strict / Moderate |
| Motion quality | High / Medium |

These selections are injected into the agent's context and govern when it accepts vs. regenerates assets.

### 7.4 Real-Time Monitoring

- The project workspace streams live execution updates via SSE.
- Each agent step (thought, tool call, result, evaluation, decision) appears in the UI as it occurs.
- Project and trace status are updated in real-time (running, paused, stopped, completed, failed).
- Asset thumbnails appear in the asset grid as they are generated.

### 7.5 Execution Controls

- **Start** — enqueue and begin execution.
- **Pause** — signal the runner to suspend after the current tool call completes; resumable.
- **Resume** — continue a paused run from where it left off (trace replay restores full context).
- **Stop** — permanently halt execution; not resumable.

### 7.6 Asset Review

- All generated images and videos are accessible in the project asset grid.
- Each asset shows its source (generated, extracted, trimmed, appended, final), creation time, and file size.
- Media streaming supports HTTP Range requests for efficient video playback.
- Final video is surfaced prominently when the run completes.

### 7.7 Model Registry

- Models are defined as JSON files under `config/models/`.
- Registry supports filtering by supported dimensions, resolution, duration limits, and input image count.
- API endpoint computes the intersection of dimension options across a selected image+video model pair.

### 7.8 Trace & Observability

- Full execution trace stored as JSON per project.
- Trace includes: agent thoughts, tool calls and their outputs, evaluation reasoning, retry attempts, and phase labels.
- Context compression kicks in automatically for long-running traces to stay within LLM context limits.
- Trace retrievable via API for external inspection.

---

## 8. System Architecture

```
Browser (Next.js CSR)
  └─ SSE stream ──────────────────────────────┐
  └─ REST API calls ──┐                        │
                      ▼                        │
          Next.js API Routes (Node.js)         │
          ├─ /api/projects  (CRUD)             │
          ├─ /api/run       (control)          │
          ├─ /api/events    (SSE publisher) ◄──┘
          ├─ /api/trace     (read)
          ├─ /api/assets    (read + stream)
          └─ /api/models    (registry)
                      │
          App Singleton (process-scoped)
          ├─ JSON stores (projects, traces, assets)
          ├─ JsonExecutionQueue
          └─ AgentRunner
                 │
                 ├─ GeminiLanguageModelBackend (LLM turns)
                 ├─ Tool Dispatcher
                 │    ├─ ToolFactory → Replicate (image/video gen)
                 │    └─ Media Executors → FFmpeg (trim/append/extract)
                 └─ ProjectEventBus (in-process pub/sub → SSE)

Storage (local filesystem under DATA_DIR)
  ├─ projects/*.json
  ├─ traces/*.json
  ├─ assets/*.json
  ├─ media/*  (image/video files)
  └─ execution-queue.json
```

---

## 9. Data Model Summary

| Entity | Key Fields |
|--------|-----------|
| **Project** | id, name, prompt, imageModelId, videoModelId, dimensions, status, finalVideoAssetId |
| **Trace** | projectId, status, steps[ ]{thought, tool, outputs, evaluation, decision, phase} |
| **Asset** | projectId, type (image/video), source, mimeType, sizeBytes, metadata, thumbnailUrl |
| **ModelDefinition** | id, type, provider, providerModelId, supportedResolutions, durationLimits, supportedDimensions |

---

## 10. API Summary

| Method | Path | Description |
|--------|------|-------------|
| GET/POST | `/api/projects` | List or create projects |
| GET/PATCH/DELETE | `/api/projects/[id]` | Project detail, update flags, delete |
| GET | `/api/projects/[id]/assets` | List assets (filter by `?type=image\|video`) |
| POST/DELETE | `/api/projects/[id]/control` | Set/clear pause or stop request |
| POST | `/api/run` | `{ projectId, action: start\|pause\|stop\|resume }` |
| GET | `/api/events/[projectId]` | SSE stream of live execution updates |
| GET | `/api/trace/[projectId]` | Full trace JSON |
| GET | `/api/models` | Model list with optional dimension intersection |
| GET | `/api/assets/[id]` | Asset metadata |
| GET | `/api/assets/[id]/media` | Media stream (Range supported) |
| GET | `/api/media/[...path]` | Path-validated file serving (thumbnails) |

---

## 11. Configuration

| Item | Location | Notes |
|------|----------|-------|
| Agent system prompt | `config/prompts/agent-system.md` | Defines agent rules and tool usage sequence |
| Quality rubric | `config/rubric/quality-rubric.md` | Appended to system prompt when present; governs evaluation logic |
| Model definitions | `config/models/*.json` | One file per model; defines capabilities and constraints |


## 12. Quality & Constraints

- **Serialized execution:** Only one project runs at a time (single-process, single-runner). Concurrent projects are queued.
- **Atomic writes:** All JSON store writes are atomic to avoid corruption.
- **Context management:** Trace compression triggers after N steps to keep Gemini context within limits.
- **Media integrity:** All media served from `DATA_DIR/media/` is path-validated to prevent directory traversal.
- **Pause/stop safety:** Control signals are honored only at clean tool-call boundaries; in-flight Replicate jobs complete before the runner suspends.

---

## 13. Success Metrics

- User can go from blank brief to a composed video without any manual editing steps.
- Agent correctly honors selected quality dimension levels (strict triggers regeneration; loose tolerates variation).
- Real-time trace stream has no meaningful lag vs. agent execution.
- Pausing and resuming a run produces identical output to an uninterrupted run on the same inputs.

---

## 14. Open Questions

- Should concurrent project execution be supported in a future version (requires moving from process singleton to a distributed queue)?
- What is the maximum practical video length / number of clips before context compression degrades agent reasoning quality?
- Should the quality rubric be user-editable in the UI, or remain a deployment-level config?
- Are there use cases that require models beyond Replicate (e.g., local models, other providers)?
