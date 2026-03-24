import { mkdir, mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IConfigLoader } from '@/lib/config/interfaces';
import {
  AssetMediaMissingError,
  AssetNotFoundError,
  JsonAssetStore,
} from '@/lib/store/json/asset-store';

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

describe('JsonAssetStore', () => {
  let dataDir: string;
  let store: JsonAssetStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-asset-'));
    store = new JsonAssetStore(new TmpConfig(dataDir));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('create adds row to index', async () => {
    const a = await store.create({
      projectId: 'proj-1',
      type: 'image',
      source: 'generated',
      metadata: { model: 'x' },
    });
    expect(a.id).toBeDefined();
    expect(a.mimeType).toBeUndefined();
    expect(a.metadata).toEqual({ model: 'x' });

    const loaded = await store.getById(a.id);
    expect(loaded?.projectId).toBe('proj-1');
    expect(loaded?.type).toBe('image');
  });

  it('saveMedia writes file and sets mimeType; getMediaPath returns absolute path', async () => {
    const a = await store.create({
      projectId: 'p1',
      type: 'image',
      source: 'generated',
    });
    const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    const abs = await store.saveMedia(a.id, buf, 'image/png');
    expect(abs).toContain('media');
    expect(abs).toContain('images');
    expect(abs).toContain(`${a.id}.png`);

    const fromDisk = await readFile(abs);
    expect(fromDisk.equals(buf)).toBe(true);

    const p = await store.getMediaPath(a.id);
    expect(p).toBe(abs);

    const updated = await store.getById(a.id);
    expect(updated?.mimeType).toBe('image/png');
    expect(updated?.sizeBytes).toBe(buf.length);
  });

  it('getMediaPath throws when mime not saved yet', async () => {
    const a = await store.create({
      projectId: 'p1',
      type: 'video',
      source: 'generated',
    });
    await expect(store.getMediaPath(a.id)).rejects.toThrow(AssetMediaMissingError);
  });

  it('listByProjectId filters by type and sorts newest first', async () => {
    const p = 'same-project';
    const a1 = await store.create({ projectId: p, type: 'image', source: 'generated' });
    await new Promise((r) => setTimeout(r, 5));
    const a2 = await store.create({ projectId: p, type: 'video', source: 'generated' });
    await new Promise((r) => setTimeout(r, 5));
    const a3 = await store.create({ projectId: p, type: 'image', source: 'extracted' });

    const all = await store.listByProjectId(p);
    expect(all.map((x) => x.id)).toEqual([a3.id, a2.id, a1.id]);

    const images = await store.listByProjectId(p, 'image');
    expect(images).toHaveLength(2);
    expect(images.every((x) => x.type === 'image')).toBe(true);
  });

  it('update shallow-merges metadata and forbids id/projectId change', async () => {
    const a = await store.create({
      projectId: 'p1',
      type: 'image',
      source: 'generated',
      metadata: { a: 1, b: 2 },
    });
    const next = await store.update(a.id, {
      metadata: { b: 3, c: 4 },
      shotId: 's1',
    });
    expect(next.metadata).toEqual({ a: 1, b: 3, c: 4 });
    expect(next.shotId).toBe('s1');

    await expect(
      store.update(a.id, { projectId: 'other' } as Parameters<typeof store.update>[1])
    ).rejects.toThrow(/projectId/);
  });

  it('update throws AssetNotFoundError when missing', async () => {
    await expect(store.update('missing', { shotId: 'x' })).rejects.toThrow(AssetNotFoundError);
  });

  it('delete removes index entry and media file', async () => {
    const a = await store.create({
      projectId: 'p1',
      type: 'image',
      source: 'generated',
    });
    await store.saveMedia(a.id, Buffer.from('hi'), 'image/jpeg');
    await store.delete(a.id);
    expect(await store.getById(a.id)).toBeNull();
    await expect(store.getMediaPath(a.id)).rejects.toThrow();
  });

  it('delete is no-op when id unknown', async () => {
    await expect(store.delete('unknown-uuid')).resolves.toBeUndefined();
  });

  it('rejects corrupt asset index JSON', async () => {
    const indexPath = path.join(dataDir, 'assets', 'index.json');
    await mkdir(path.dirname(indexPath), { recursive: true });
    await writeFile(indexPath, '{ not valid json', 'utf8');
    await expect(store.getById('any')).rejects.toThrow(/JSON|Unexpected/);
  });

  it('rejects index with invalid asset shape', async () => {
    const indexPath = path.join(dataDir, 'assets', 'index.json');
    await mkdir(path.dirname(indexPath), { recursive: true });
    await writeFile(
      indexPath,
      JSON.stringify({
        version: 1,
        assets: { x: { id: 'wrong-id', projectId: 'p', type: 'image', source: 'generated', createdAt: '', updatedAt: '' } },
      }),
      'utf8'
    );
    await expect(store.getById('x')).rejects.toThrow(/Corrupt asset index/);
  });

  it('parallel creates both persist (index mutex)', async () => {
    const results = await Promise.all([
      store.create({ projectId: 'p', type: 'image', source: 'generated' }),
      store.create({ projectId: 'p', type: 'image', source: 'generated' }),
      store.create({ projectId: 'p', type: 'video', source: 'generated' }),
    ]);
    const ids = new Set(results.map((r) => r.id));
    expect(ids.size).toBe(3);
    const list = await store.listByProjectId('p');
    expect(list).toHaveLength(3);
  });
});

describe('mimeTypeToExtension', () => {
  it('maps common types and strips parameters', async () => {
    const { mimeTypeToExtension } = await import('@/lib/store/json/asset-store');
    expect(mimeTypeToExtension('image/png')).toBe('png');
    expect(mimeTypeToExtension('IMAGE/JPEG; charset=binary')).toBe('jpg');
    expect(mimeTypeToExtension('application/unknown')).toBe('bin');
  });
});
