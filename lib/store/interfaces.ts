export type ProjectStatus =
  | 'draft'
  | 'queued'
  | 'running'
  | 'paused'
  | 'stopped'
  | 'failed'
  | 'completed';

export interface Project {
  id: string;
  name: string;
  status: ProjectStatus;
  prompt: string;
  imageModelId: string;
  videoModelId: string;
  dimensions: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  finalVideoAssetId?: string;
  pauseRequested: boolean;
  stopRequested: boolean;
  interruptedByRestart?: boolean;
  failureReason?: string;
}

/** Fields accepted by `IProjectStore.create` (no id/timestamps). */
export interface ProjectCreate {
  name: string;
  prompt: string;
  imageModelId: string;
  videoModelId: string;
  dimensions: Record<string, string>;
  /** Defaults to `draft`. */
  status?: Extract<ProjectStatus, 'draft' | 'queued'>;
}

export interface IProjectStore {
  create(project: ProjectCreate): Promise<Project>;
  getById(id: string): Promise<Project | null>;
  list(options?: {
    sort?: 'newest' | 'oldest';
    limit?: number;
  }): Promise<Project[]>;
  update(id: string, patch: Partial<Project>): Promise<Project>;
  setControlFlags(
    id: string,
    flags: { pauseRequested?: boolean; stopRequested?: boolean }
  ): Promise<void>;
  clearControlFlags(id: string): Promise<void>;
  delete(id: string): Promise<void>;
}

/** Asset provenance (optional source refs and note). */
export type AssetSource =
  | 'generated'
  | 'extracted'
  | 'trimmed'
  | 'appended'
  | 'final';

export interface Asset {
  id: string;
  projectId: string;
  type: 'image' | 'video';
  /** Set after `saveMedia`; absent until first successful save. */
  mimeType?: string;
  source: AssetSource;
  shotId?: string;
  createdAt: string;
  updatedAt: string;
  /** Arbitrary provenance (model, prompt, sourceVideoId, etc.). */
  metadata: Record<string, unknown>;
  thumbnailUrl?: string;
  sizeBytes?: number;
}

/** Fields accepted by `IAssetStore.create` (no id/timestamps/mime). */
export interface AssetCreate {
  projectId: string;
  type: 'image' | 'video';
  source: AssetSource;
  shotId?: string;
  metadata?: Record<string, unknown>;
}

export interface IAssetStore {
  create(asset: AssetCreate): Promise<Asset>;
  getById(id: string): Promise<Asset | null>;
  listByProjectId(
    projectId: string,
    type?: 'image' | 'video'
  ): Promise<Asset[]>;
  update(id: string, patch: Partial<Asset>): Promise<Asset>;
  getMediaPath(id: string): Promise<string>;
  saveMedia(id: string, buffer: Buffer, mimeType: string): Promise<string>;
  delete(id: string): Promise<void>;
}

// --- Trace ---

export const TRACE_DOCUMENT_VERSION = '1.0' as const;

/** Execution lifecycle only; draft/queued live on Project until run starts. */
export type TraceRunStatus =
  | 'running'
  | 'paused'
  | 'stopped'
  | 'failed'
  | 'completed';

export type TraceStepStatus = 'completed' | 'failed' | 'canceled';

export type TracePhase =
  | 'parse'
  | 'image_loop'
  | 'video_generation'
  | 'evaluation'
  | 'trim'
  | 'append'
  | 'assembly'
  | 'general';

/** Agent tool names used in trace steps. */
export const AGENT_TOOL_NAMES = [
  'generate_image',
  'generate_video',
  'read_image',
  'read_video',
  'trim_video',
  'append_videos',
  'extract_frame',
] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

export interface TraceToolCall {
  name: string;
  inputs: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  /** Stable id for Gemini functionCall / functionResponse replay; default fc_${name}_0 */
  functionCallId?: string;
}

export interface TraceStep {
  id: string;
  sequence: number;
  timestamp: string;
  thought: string;
  status: TraceStepStatus;
  tool?: TraceToolCall;
  retryAttempt?: number;
  shotId?: string;
  phase?: TracePhase;
  evaluation?: { dimension: string; result: string; reason?: string };
  decision?: { action: string; reason?: string };
}

export interface TraceContextSummary {
  text: string;
  summarizedUpToSequence: number;
}

export interface Trace {
  version: typeof TRACE_DOCUMENT_VERSION;
  projectId: string;
  startedAt: string;
  lastUpdatedAt: string;
  status: TraceRunStatus;
  steps: TraceStep[];
  contextSummary?: TraceContextSummary;
}

/**
 * Input for `appendStep`. Store assigns monotonic `sequence` and `timestamp` (ISO).
 */
export interface TraceStepInput {
  id: string;
  thought: string;
  /** Defaults to `completed`. */
  status?: TraceStepStatus;
  tool?: TraceToolCall;
  retryAttempt?: number;
  shotId?: string;
  phase?: TracePhase;
  evaluation?: TraceStep['evaluation'];
  decision?: TraceStep['decision'];
}

export interface ITraceStore {
  create(
    projectId: string,
    options?: { initialStatus?: TraceRunStatus }
  ): Promise<Trace>;
  getByProjectId(projectId: string): Promise<Trace | null>;
  appendStep(projectId: string, step: TraceStepInput): Promise<TraceStep>;
  updateStatus(projectId: string, status: TraceRunStatus): Promise<void>;
  /** Highest `sequence` among steps with `status === 'completed'`, or -1 if none. */
  getLastCompletedSequence(projectId: string): Promise<number>;
  setContextSummary(
    projectId: string,
    summary: TraceContextSummary
  ): Promise<void>;
  clear(projectId: string): Promise<void>;
}
