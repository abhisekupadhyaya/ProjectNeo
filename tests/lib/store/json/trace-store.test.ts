import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IConfigLoader } from '@/lib/config/interfaces';
import {
  JsonTraceStore,
  TraceConflictError,
  TraceNotFoundError,
} from '@/lib/store/json/trace-store';

class TmpConfig implements IConfigLoader {
  constructor(readonly dir: string) {}
  getDataDir(): string {
    return this.dir;
  }
  getReplicateApiToken(): string | undefined {
    return undefined;
  }
  getGeminiApiKey(): string | undefined {
    return undefined;
  }
  getConfigDir(): string {
    return path.join(this.dir, 'config');
  }
}

function stepInput(id: string, thought: string, overrides?: Partial<{ status: 'completed' | 'failed' | 'canceled' }>) {
  return {
    id,
    thought,
    ...(overrides?.status !== undefined ? { status: overrides.status } : {}),
  };
}

describe('JsonTraceStore', () => {
  let dataDir: string;
  let store: JsonTraceStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-trace-'));
    store = new JsonTraceStore(new TmpConfig(dataDir));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('create → empty steps, timestamps, default running', async () => {
    const t = await store.create('proj-1');
    expect(t.version).toBe('1.0');
    expect(t.projectId).toBe('proj-1');
    expect(t.steps).toEqual([]);
    expect(t.status).toBe('running');
    expect(t.startedAt).toBe(t.lastUpdatedAt);
    const again = await store.getByProjectId('proj-1');
    expect(again?.steps).toHaveLength(0);
  });

  it('create with initialStatus', async () => {
    const t = await store.create('proj-1', { initialStatus: 'paused' });
    expect(t.status).toBe('paused');
  });

  it('create twice throws TraceConflictError', async () => {
    await store.create('proj-1');
    await expect(store.create('proj-1')).rejects.toThrow(TraceConflictError);
  });

  it('appendStep ×3 assigns sequences 1,2,3 and advances lastUpdatedAt', async () => {
    await store.create('proj-1');
    const s1 = await store.appendStep('proj-1', stepInput('a', 'first'));
    const s2 = await store.appendStep('proj-1', stepInput('b', 'second'));
    const s3 = await store.appendStep('proj-1', stepInput('c', 'third'));
    expect(s1.sequence).toBe(1);
    expect(s2.sequence).toBe(2);
    expect(s3.sequence).toBe(3);
    const full = await store.getByProjectId('proj-1');
    expect(full?.steps).toHaveLength(3);
    expect(new Date(full!.lastUpdatedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(full!.startedAt).getTime()
    );
  });

  it('getLastCompletedSequence respects step status', async () => {
    await store.create('proj-1');
    await store.appendStep('proj-1', { id: '1', thought: 'ok', status: 'completed' });
    await store.appendStep('proj-1', { id: '2', thought: 'bad', status: 'failed' });
    await store.appendStep('proj-1', { id: '3', thought: 'ok2', status: 'completed' });
    expect(await store.getLastCompletedSequence('proj-1')).toBe(3);
  });

  it('getLastCompletedSequence returns -1 when no completed steps', async () => {
    await store.create('proj-1');
    await store.appendStep('proj-1', { id: '1', thought: 'bad', status: 'failed' });
    expect(await store.getLastCompletedSequence('proj-1')).toBe(-1);
  });

  it('updateStatus persists', async () => {
    await store.create('proj-1');
    await store.updateStatus('proj-1', 'completed');
    expect((await store.getByProjectId('proj-1'))?.status).toBe('completed');
  });

  it('setContextSummary round-trip', async () => {
    await store.create('proj-1');
    await store.appendStep('proj-1', stepInput('x', 'thought'));
    await store.setContextSummary('proj-1', {
      text: 'summary',
      summarizedUpToSequence: 1,
    });
    const t = await store.getByProjectId('proj-1');
    expect(t?.contextSummary).toEqual({
      text: 'summary',
      summarizedUpToSequence: 1,
    });
  });

  it('clear removes file', async () => {
    await store.create('proj-1');
    await store.clear('proj-1');
    expect(await store.getByProjectId('proj-1')).toBeNull();
  });

  it('appendStep throws TraceNotFoundError when trace missing', async () => {
    await expect(
      store.appendStep('missing', stepInput('a', 'nope'))
    ).rejects.toThrow(TraceNotFoundError);
  });

  it('getLastCompletedSequence throws TraceNotFoundError when trace missing', async () => {
    await expect(store.getLastCompletedSequence('missing')).rejects.toThrow(
      TraceNotFoundError
    );
  });

  it('rejects empty thought', async () => {
    await store.create('proj-1');
    await expect(
      store.appendStep('proj-1', { id: 'a', thought: '   ' })
    ).rejects.toThrow(/thought/);
  });

  it('rejects invalid tool name when strictToolNames', async () => {
    await store.create('proj-1');
    await expect(
      store.appendStep('proj-1', {
        id: 'a',
        thought: 'x',
        tool: { name: 'not_a_real_tool', inputs: {} },
      })
    ).rejects.toThrow(/tool\.name/);
  });

  it('concurrent appendStep produces unique monotonic sequences', async () => {
    await store.create('proj-1');
    const n = 25;
    await Promise.all(
      Array.from({ length: n }, (_, i) =>
        store.appendStep('proj-1', stepInput(`id-${i}`, `thought ${i}`))
      )
    );
    const t = await store.getByProjectId('proj-1');
    const seqs = t!.steps.map((s) => s.sequence).sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: n }, (_, i) => i + 1));
    expect(new Set(seqs).size).toBe(n);
  });
});

describe('JsonTraceStore non-strict tool names', () => {
  let dataDir: string;
  let store: JsonTraceStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-trace-'));
    store = new JsonTraceStore(new TmpConfig(dataDir), { strictToolNames: false });
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('allows arbitrary tool name when strictToolNames false', async () => {
    await store.create('p1');
    const s = await store.appendStep('p1', {
      id: 'a',
      thought: 'x',
      tool: { name: 'custom_tool', inputs: { a: 1 } },
    });
    expect(s.tool?.name).toBe('custom_tool');
  });
});
