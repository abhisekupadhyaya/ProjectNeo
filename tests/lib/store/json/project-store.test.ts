import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { JsonProjectStore, ProjectNotFoundError } from '@/lib/store/json/project-store';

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

describe('JsonProjectStore', () => {
  let dataDir: string;
  let store: JsonProjectStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-proj-'));
    store = new JsonProjectStore(new TmpConfig(dataDir));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('create, getById, list, update, control flags, delete', async () => {
    const p = await store.create({
      name: 'N',
      prompt: 'hello',
      imageModelId: 'img-1',
      videoModelId: 'vid-1',
      dimensions: { a: '1' },
    });
    expect(p.id).toBeDefined();
    expect(p.status).toBe('draft');

    const loaded = await store.getById(p.id);
    expect(loaded?.prompt).toBe('hello');

    const listed = await store.list({ sort: 'newest' });
    expect(listed).toHaveLength(1);

    await store.update(p.id, { status: 'running' });
    expect((await store.getById(p.id))?.status).toBe('running');

    await store.setControlFlags(p.id, { pauseRequested: true });
    expect((await store.getById(p.id))?.pauseRequested).toBe(true);

    await store.clearControlFlags(p.id);
    expect((await store.getById(p.id))?.pauseRequested).toBe(false);

    await store.delete(p.id);
    expect(await store.getById(p.id)).toBeNull();
  });

  it('update throws ProjectNotFoundError when missing', async () => {
    await expect(store.update('missing-id', { status: 'failed' })).rejects.toThrow(
      ProjectNotFoundError
    );
  });

  it('rejects create without prompt', async () => {
    await expect(
      store.create({
        name: '',
        prompt: '   ',
        imageModelId: 'i',
        videoModelId: 'v',
        dimensions: {},
      })
    ).rejects.toThrow(/prompt/);
  });
});
