import { loadAgentSystemPrompt } from '@/lib/agent/load-system-prompt';
import { loadQualityRubricText } from '@/lib/agent/load-quality-rubric';
import type { AgentRuntimeHooks } from '@/lib/agent/interfaces';
import { emitProjectEvent } from '@/lib/runtime/project-event-bus';
import { getAppSingleton } from '@/lib/server/app-singleton';
import { ReplicateCanceledError } from '@/lib/replicate/errors';
import type { Project } from '@/lib/store/interfaces';
import { ProjectNotFoundError } from '@/lib/store/json/project-store';

export type RunAction = 'start' | 'pause' | 'stop' | 'resume';

const G = globalThis as unknown as {
  __agentRuntimeState?: {
    activeProjectId: string | null;
    abortController: AbortController | null;
    opChain: Promise<void>;
  };
};

function state() {
  if (!G.__agentRuntimeState) {
    G.__agentRuntimeState = {
      activeProjectId: null,
      abortController: null,
      opChain: Promise.resolve(),
    };
  }
  return G.__agentRuntimeState;
}

export function getActiveRunnerProjectId(): string | null {
  return state().activeProjectId;
}

function scheduleOp<T>(fn: () => Promise<T>): Promise<T> {
  const s = state();
  const next = s.opChain.then(() => fn());
  s.opChain = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function makeHooks(): AgentRuntimeHooks {
  return {
    onStepAppended(pid, step) {
      emitProjectEvent(pid, { type: 'step', step });
      const out = step.tool?.outputs as Record<string, unknown> | undefined;
      const aid = out && typeof out.assetId === 'string' ? out.assetId : undefined;
      if (aid) {
        emitProjectEvent(pid, { type: 'asset', assetId: aid });
      }
    },
    onTraceStatus(pid, status) {
      emitProjectEvent(pid, { type: 'trace', status });
    },
    onProjectStatus(pid, status) {
      emitProjectEvent(pid, { type: 'project', status });
    },
  };
}

async function buildSystemInstruction(): Promise<string> {
  const { config } = getAppSingleton();
  const base = (await loadAgentSystemPrompt()).trim();
  const rubric = await loadQualityRubricText(config);
  if (!rubric) return base;
  return `${base}\n\n## Quality rubric (human-authored)\n\n${rubric}`;
}

async function runOneProject(projectId: string): Promise<void> {
  const s = getAppSingleton();
  const { projectStore, traceStore, runner } = s;
  const st = state();

  const ac = new AbortController();
  st.abortController = ac;
  st.activeProjectId = projectId;

  const hooks = makeHooks();

  try {
    await projectStore.update(projectId, { status: 'running' });
    emitProjectEvent(projectId, { type: 'project', status: 'running' });

    const systemInstruction = await buildSystemInstruction();

    await runner.run(projectId, {
      signal: ac.signal,
      systemInstruction,
      hooks,
    });
  } catch (err) {
    const aborted = ac.signal.aborted;
    const canceled =
      err instanceof ReplicateCanceledError ||
      (err instanceof Error && err.name === 'AbortError');
    const proj = await projectStore.getById(projectId);

    if (aborted || canceled) {
      if (proj?.pauseRequested) {
        await traceStore.updateStatus(projectId, 'paused');
        await projectStore.update(projectId, { status: 'paused' });
        emitProjectEvent(projectId, { type: 'trace', status: 'paused' });
        emitProjectEvent(projectId, { type: 'project', status: 'paused' });
        return;
      }
      if (proj?.stopRequested) {
        await traceStore.updateStatus(projectId, 'stopped');
        await projectStore.update(projectId, { status: 'stopped' });
        await projectStore.clearControlFlags(projectId);
        emitProjectEvent(projectId, { type: 'trace', status: 'stopped' });
        emitProjectEvent(projectId, { type: 'project', status: 'stopped' });
        return;
      }
    }

    const message = err instanceof Error ? err.message : String(err);
    await traceStore.updateStatus(projectId, 'failed').catch(() => undefined);
    await projectStore.update(projectId, {
      status: 'failed',
      failureReason: message,
    });
    emitProjectEvent(projectId, { type: 'trace', status: 'failed' });
    emitProjectEvent(projectId, { type: 'project', status: 'failed' });
    throw err;
  } finally {
    st.abortController = null;
    st.activeProjectId = null;
  }

  await drainQueue();
}

async function drainQueue(): Promise<void> {
  const { queue, projectStore } = getAppSingleton();
  const next = await queue.dequeue();
  if (!next) return;
  const p = await projectStore.getById(next);
  if (!p || (p.status !== 'queued' && p.status !== 'draft')) {
    await drainQueue();
    return;
  }
  await runOneProject(next);
}

async function handleStart(projectId: string): Promise<Project> {
  const { projectStore, queue } = getAppSingleton();
  const st = state();
  const project = await projectStore.getById(projectId);
  if (!project) {
    throw new ProjectNotFoundError(projectId);
  }

  if (
    project.status === 'completed' ||
    project.status === 'stopped'
  ) {
    throw new Error(`Cannot start project in status "${project.status}"`);
  }

  if (project.status === 'running' && st.activeProjectId === projectId) {
    return project;
  }

  if (project.status === 'paused') {
    throw new Error('Project is paused; use action "resume" instead of "start"');
  }

  if (st.activeProjectId !== null && st.activeProjectId !== projectId) {
    await queue.enqueue(projectId);
    const updated = await projectStore.update(projectId, { status: 'queued' });
    emitProjectEvent(projectId, { type: 'project', status: 'queued' });
    return updated;
  }

  if (project.status === 'failed') {
    throw new Error('Project failed; use action "resume" to retry from last completed step');
  }

  if (project.status === 'running' && st.activeProjectId !== projectId) {
    await queue.enqueue(projectId);
    return await projectStore.update(projectId, { status: 'queued' });
  }

  await runOneProject(projectId);
  const after = await projectStore.getById(projectId);
  return after ?? project;
}

async function handleResume(projectId: string): Promise<Project> {
  const { projectStore } = getAppSingleton();
  const st = state();
  const project = await projectStore.getById(projectId);
  if (!project) {
    throw new ProjectNotFoundError(projectId);
  }

  if (project.status !== 'paused' && project.status !== 'failed') {
    throw new Error(
      `Resume requires status "paused" or "failed"; got "${project.status}"`
    );
  }

  await projectStore.clearControlFlags(projectId);
  const patched = await projectStore.update(projectId, {
    failureReason: null,
    interruptedByRestart: null,
  } as unknown as Partial<Project>);

  if (st.activeProjectId !== null && st.activeProjectId !== projectId) {
    const { queue } = getAppSingleton();
    await queue.enqueue(projectId);
    return await projectStore.update(projectId, { status: 'queued' });
  }

  await runOneProject(projectId);
  const after = await projectStore.getById(projectId);
  return after ?? patched;
}

async function handlePause(projectId: string): Promise<Project> {
  const { projectStore } = getAppSingleton();
  const st = state();
  const project = await projectStore.getById(projectId);
  if (!project) {
    throw new ProjectNotFoundError(projectId);
  }

  await projectStore.setControlFlags(projectId, { pauseRequested: true });

  if (st.activeProjectId === projectId && st.abortController) {
    st.abortController.abort();
  }

  return (await projectStore.getById(projectId)) ?? project;
}

async function handleStop(projectId: string): Promise<Project> {
  const { projectStore } = getAppSingleton();
  const st = state();
  const project = await projectStore.getById(projectId);
  if (!project) {
    throw new ProjectNotFoundError(projectId);
  }

  await projectStore.setControlFlags(projectId, { stopRequested: true });

  if (st.activeProjectId === projectId && st.abortController) {
    st.abortController.abort();
  }

  return (await projectStore.getById(projectId)) ?? project;
}

/**
 * Serialized entrypoint for HTTP `/api/run`.
 */
export function dispatchRunAction(
  projectId: string,
  action: RunAction
): Promise<Project> {
  return scheduleOp(async () => {
    switch (action) {
      case 'start':
        return handleStart(projectId);
      case 'resume':
        return handleResume(projectId);
      case 'pause':
        return handlePause(projectId);
      case 'stop':
        return handleStop(projectId);
      default: {
        const _exhaustive: never = action;
        throw new Error(`Unknown action: ${_exhaustive}`);
      }
    }
  });
}
