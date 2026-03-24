import type { IProjectStore, ITraceStore } from '@/lib/store/interfaces';

/**
 * If the project looks active on disk but no runner holds this id, mark interrupted.
 * Call from project GET before returning payload.
 */
export async function cleanupIfInterrupted(
  projectId: string,
  projectStore: IProjectStore,
  traceStore: ITraceStore,
  activeRunnerProjectId: string | null
): Promise<boolean> {
  const p = await projectStore.getById(projectId);
  if (!p) return false;
  if (p.status !== 'running' && p.status !== 'paused') {
    return false;
  }
  if (activeRunnerProjectId === projectId) {
    return false;
  }
  await projectStore.update(projectId, {
    status: 'failed',
    failureReason: 'interrupted_by_restart',
    interruptedByRestart: true,
  });
  try {
    await traceStore.updateStatus(projectId, 'failed');
  } catch {
    /* trace may not exist yet */
  }
  await projectStore.clearControlFlags(projectId);
  return true;
}
