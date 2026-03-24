import fs from 'fs/promises';
import path from 'path';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { writeFileAtomic } from '../atomic-write';
import type {
  ITraceStore,
  Trace,
  TraceContextSummary,
  TraceRunStatus,
  TraceStep,
  TraceStepInput,
  TraceStepStatus,
} from '../interfaces';
import { AGENT_TOOL_NAMES, TRACE_DOCUMENT_VERSION } from '../interfaces';

const AGENT_TOOL_SET = new Set<string>(AGENT_TOOL_NAMES);

/**
 * Thrown when a trace file is required but missing.
 */
export class TraceNotFoundError extends Error {
  constructor(readonly projectId: string) {
    super(`Trace not found: ${projectId}`);
    this.name = 'TraceNotFoundError';
  }
}

/**
 * Thrown when `create` is called but a trace already exists for the project.
 */
export class TraceConflictError extends Error {
  constructor(
    readonly projectId: string,
    message = `Trace already exists for project: ${projectId}`
  ) {
    super(message);
    this.name = 'TraceConflictError';
  }
}

function isTraceRunStatus(value: unknown): value is TraceRunStatus {
  return (
    value === 'running' ||
    value === 'paused' ||
    value === 'stopped' ||
    value === 'failed' ||
    value === 'completed'
  );
}

function isTraceStepStatus(value: unknown): value is TraceStepStatus {
  return value === 'completed' || value === 'failed' || value === 'canceled';
}

function isTraceToolCall(value: unknown): value is Trace['steps'][0]['tool'] {
  if (value === null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  if (typeof o.name !== 'string' || typeof o.inputs !== 'object' || o.inputs === null) {
    return false;
  }
  if (Array.isArray(o.inputs)) return false;
  if (o.outputs !== undefined) {
    if (typeof o.outputs !== 'object' || o.outputs === null || Array.isArray(o.outputs)) {
      return false;
    }
  }
  if (o.functionCallId !== undefined && typeof o.functionCallId !== 'string') {
    return false;
  }
  return true;
}

function isTraceStep(value: unknown): value is TraceStep {
  if (value === null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  if (typeof o.id !== 'string') return false;
  if (typeof o.sequence !== 'number' || !Number.isInteger(o.sequence)) return false;
  if (typeof o.timestamp !== 'string') return false;
  if (typeof o.thought !== 'string') return false;
  if (!isTraceStepStatus(o.status)) return false;
  if (o.tool !== undefined && !isTraceToolCall(o.tool)) return false;
  if (o.retryAttempt !== undefined && typeof o.retryAttempt !== 'number') return false;
  if (o.shotId !== undefined && typeof o.shotId !== 'string') return false;
  if (o.phase !== undefined && typeof o.phase !== 'string') return false;
  if (o.evaluation !== undefined) {
    const e = o.evaluation as Record<string, unknown>;
    if (typeof e.dimension !== 'string' || typeof e.result !== 'string') return false;
    if (e.reason !== undefined && typeof e.reason !== 'string') return false;
  }
  if (o.decision !== undefined) {
    const d = o.decision as Record<string, unknown>;
    if (typeof d.action !== 'string') return false;
    if (d.reason !== undefined && typeof d.reason !== 'string') return false;
  }
  return true;
}

function isTraceContextSummary(value: unknown): value is TraceContextSummary {
  if (value === null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.text === 'string' &&
    typeof o.summarizedUpToSequence === 'number' &&
    Number.isInteger(o.summarizedUpToSequence)
  );
}

function isTraceDocument(value: unknown): value is Trace {
  if (value === null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  if (o.version !== TRACE_DOCUMENT_VERSION) return false;
  if (typeof o.projectId !== 'string') return false;
  if (typeof o.startedAt !== 'string') return false;
  if (typeof o.lastUpdatedAt !== 'string') return false;
  if (!isTraceRunStatus(o.status)) return false;
  if (!Array.isArray(o.steps)) return false;
  for (const s of o.steps) {
    if (!isTraceStep(s)) return false;
  }
  if (o.contextSummary !== undefined && !isTraceContextSummary(o.contextSummary)) {
    return false;
  }
  return true;
}

function validateTraceStepInput(
  input: TraceStepInput,
  options: { strictToolNames: boolean }
): void {
  if (!input.id?.trim()) {
    throw new Error('TraceStepInput.id is required');
  }
  if (typeof input.thought !== 'string') {
    throw new Error('TraceStepInput.thought must be a string');
  }
  if (!input.thought.trim()) {
    throw new Error('TraceStepInput.thought must be non-empty (trimmed)');
  }
  if (input.tool !== undefined) {
    if (!isTraceToolCall(input.tool)) {
      throw new Error('TraceStepInput.tool is invalid');
    }
    if (options.strictToolNames) {
      if (!AGENT_TOOL_SET.has(input.tool.name)) {
        throw new Error(
          `TraceStepInput.tool.name must be one of: ${AGENT_TOOL_NAMES.join(', ')}`
        );
      }
    }
  }
  if (input.status !== undefined && !isTraceStepStatus(input.status)) {
    throw new Error('TraceStepInput.status is invalid');
  }
}

export interface JsonTraceStoreOptions {
  /** When true (default), `tool.name` must be an agent tool id. */
  strictToolNames?: boolean;
}

/**
 * JSON file-backed trace store. One file per project under `{dataDir}/traces/{projectId}.json`.
 */
export class JsonTraceStore implements ITraceStore {
  private readonly projectLocks = new Map<string, Promise<void>>();
  private readonly strictToolNames: boolean;

  constructor(
    private readonly config: IConfigLoader,
    options: JsonTraceStoreOptions = {}
  ) {
    this.strictToolNames = options.strictToolNames !== false;
  }

  private tracesDir(): string {
    return path.join(this.config.getDataDir(), 'traces');
  }

  private filePath(projectId: string): string {
    return path.join(this.tracesDir(), `${projectId}.json`);
  }

  private withProjectLock<T>(projectId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.projectLocks.get(projectId) ?? Promise.resolve();
    const run = prev.then(fn, fn);
    this.projectLocks.set(
      projectId,
      run.then(
        () => undefined,
        () => undefined
      )
    );
    return run;
  }

  private async readTrace(projectId: string): Promise<Trace | null> {
    const fp = this.filePath(projectId);
    try {
      const raw = await fs.readFile(fp, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!isTraceDocument(parsed)) {
        throw new Error(`Corrupt trace JSON: ${fp}`);
      }
      if (parsed.projectId !== projectId) {
        throw new Error(`Trace projectId mismatch in file ${fp}`);
      }
      return parsed;
    } catch (e) {
      if (
        e &&
        typeof e === 'object' &&
        'code' in e &&
        (e as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        return null;
      }
      throw e;
    }
  }

  private async writeTrace(trace: Trace): Promise<void> {
    const next: Trace = {
      ...trace,
      lastUpdatedAt: new Date().toISOString(),
    };
    await writeFileAtomic(
      this.filePath(trace.projectId),
      JSON.stringify(next, null, 2)
    );
  }

  async create(
    projectId: string,
    options?: { initialStatus?: TraceRunStatus }
  ): Promise<Trace> {
    return this.withProjectLock(projectId, async () => {
      const fp = this.filePath(projectId);
      try {
        await fs.access(fp);
        throw new TraceConflictError(projectId);
      } catch (e) {
        if (e instanceof TraceConflictError) throw e;
        if (
          e &&
          typeof e === 'object' &&
          'code' in e &&
          (e as NodeJS.ErrnoException).code !== 'ENOENT'
        ) {
          throw e;
        }
      }

      const now = new Date().toISOString();
      const status: TraceRunStatus = options?.initialStatus ?? 'running';
      const trace: Trace = {
        version: TRACE_DOCUMENT_VERSION,
        projectId,
        startedAt: now,
        lastUpdatedAt: now,
        status,
        steps: [],
      };
      await writeFileAtomic(fp, JSON.stringify(trace, null, 2));
      return trace;
    });
  }

  async getByProjectId(projectId: string): Promise<Trace | null> {
    return this.readTrace(projectId);
  }

  async appendStep(
    projectId: string,
    step: TraceStepInput
  ): Promise<TraceStep> {
    validateTraceStepInput(step, { strictToolNames: this.strictToolNames });

    return this.withProjectLock(projectId, async () => {
      const existing = await this.readTrace(projectId);
      if (!existing) {
        throw new TraceNotFoundError(projectId);
      }

      const maxSeq =
        existing.steps.length === 0
          ? 0
          : Math.max(...existing.steps.map((s) => s.sequence));
      const sequence = maxSeq + 1;
      const timestamp = new Date().toISOString();
      const status: TraceStepStatus = step.status ?? 'completed';

      const full: TraceStep = {
        id: step.id.trim(),
        sequence,
        timestamp,
        thought: step.thought,
        status,
        ...(step.tool !== undefined ? { tool: step.tool } : {}),
        ...(step.retryAttempt !== undefined ? { retryAttempt: step.retryAttempt } : {}),
        ...(step.shotId !== undefined ? { shotId: step.shotId } : {}),
        ...(step.phase !== undefined ? { phase: step.phase } : {}),
        ...(step.evaluation !== undefined ? { evaluation: step.evaluation } : {}),
        ...(step.decision !== undefined ? { decision: step.decision } : {}),
      };

      const nextTrace: Trace = {
        ...existing,
        steps: [...existing.steps, full],
        lastUpdatedAt: timestamp,
      };
      await this.writeTrace(nextTrace);
      return full;
    });
  }

  async updateStatus(projectId: string, status: TraceRunStatus): Promise<void> {
    return this.withProjectLock(projectId, async () => {
      const existing = await this.readTrace(projectId);
      if (!existing) {
        throw new TraceNotFoundError(projectId);
      }
      await this.writeTrace({ ...existing, status });
    });
  }

  async getLastCompletedSequence(projectId: string): Promise<number> {
    const trace = await this.readTrace(projectId);
    if (!trace) {
      throw new TraceNotFoundError(projectId);
    }
    let max = -1;
    for (const s of trace.steps) {
      if (s.status === 'completed' && s.sequence > max) {
        max = s.sequence;
      }
    }
    return max;
  }

  async setContextSummary(
    projectId: string,
    summary: TraceContextSummary
  ): Promise<void> {
    if (!isTraceContextSummary(summary)) {
      throw new Error('Invalid TraceContextSummary');
    }
    return this.withProjectLock(projectId, async () => {
      const existing = await this.readTrace(projectId);
      if (!existing) {
        throw new TraceNotFoundError(projectId);
      }
      await this.writeTrace({ ...existing, contextSummary: summary });
    });
  }

  async clear(projectId: string): Promise<void> {
    return this.withProjectLock(projectId, async () => {
      const fp = this.filePath(projectId);
      try {
        await fs.unlink(fp);
      } catch (e) {
        if (
          e &&
          typeof e === 'object' &&
          'code' in e &&
          (e as NodeJS.ErrnoException).code === 'ENOENT'
        ) {
          return;
        }
        throw e;
      }
    });
  }
}
