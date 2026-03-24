import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import { executeReadImage } from '@/lib/agent/tools/read-image';

describe('executeReadImage', () => {
  let dataDir: string;
  let assetStore: JsonAssetStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-read-img-'));
    assetStore = new JsonAssetStore({
      getDataDir: () => dataDir,
      getConfigDir: () => path.join(dataDir, 'config'),
      getReplicateApiToken: () => undefined,
      getGeminiApiKey: () => undefined,
    });
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('returns MediaRef', async () => {
    const img = await assetStore.create({
      projectId: 'proj-1',
      type: 'image',
      source: 'generated',
    });
    await assetStore.saveMedia(img.id, Buffer.from([0xff, 0xd8, 0xff]), 'image/jpeg');

    const ref = await executeReadImage(
      {
        assetStore,
        projectId: 'proj-1',
      },
      { assetId: img.id }
    );

    expect(ref.assetId).toBe(img.id);
    expect(ref.assetType).toBe('image');
    expect(ref.mimeType).toBe('image/jpeg');
    expect(ref.path).toContain(img.id);
  });

  it('rejects wrong project', async () => {
    const img = await assetStore.create({
      projectId: 'other',
      type: 'image',
      source: 'generated',
    });
    await assetStore.saveMedia(img.id, Buffer.from([1]), 'image/png');

    await expect(
      executeReadImage({ assetStore, projectId: 'proj-1' }, { assetId: img.id })
    ).rejects.toThrow(/does not belong/);
  });
});
