import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IVideoAppendExecutor } from '@/lib/media/interfaces';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import { executeAppendVideos } from '@/lib/agent/tools/append-videos';

describe('executeAppendVideos', () => {
  let dataDir: string;
  let assetStore: JsonAssetStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-app-tool-'));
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

  it('delegates to executor and returns MediaRef', async () => {
    const out = await assetStore.create({
      projectId: 'proj-1',
      type: 'video',
      source: 'appended',
    });
    await assetStore.saveMedia(out.id, Buffer.from('mp4'), 'video/mp4');

    const appendExecutor: IVideoAppendExecutor = {
      append: vi.fn().mockResolvedValue({
        assetId: out.id,
        durationSeconds: 10,
      }),
    };

    const ref = await executeAppendVideos(
      {
        assetStore,
        appendExecutor,
        projectId: 'proj-1',
        shotIds: ['sh1', 'sh2'],
      },
      { assetIds: ['a', 'b'] }
    );

    expect(ref.assetId).toBe(out.id);
    expect(ref.durationSeconds).toBe(10);
    expect(appendExecutor.append).toHaveBeenCalledWith(
      expect.objectContaining({
        assetIds: ['a', 'b'],
        projectId: 'proj-1',
        shotIds: ['sh1', 'sh2'],
      })
    );
  });
});
