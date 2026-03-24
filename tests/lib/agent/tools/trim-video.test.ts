import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IVideoTrimExecutor } from '@/lib/media/interfaces';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import { executeTrimVideo } from '@/lib/agent/tools/trim-video';

describe('executeTrimVideo', () => {
  let dataDir: string;
  let assetStore: JsonAssetStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-trim-tool-'));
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
      source: 'trimmed',
    });
    await assetStore.saveMedia(out.id, Buffer.from('mp4'), 'video/mp4');

    const trimExecutor: IVideoTrimExecutor = {
      trim: vi.fn().mockResolvedValue({
        assetId: out.id,
        durationSeconds: 5,
      }),
    };

    const ref = await executeTrimVideo(
      {
        assetStore,
        trimExecutor,
        projectId: 'proj-1',
        shotId: 's1',
      },
      { assetId: 'src-1', startSeconds: 1, endSeconds: 6 }
    );

    expect(ref.assetId).toBe(out.id);
    expect(ref.assetType).toBe('video');
    expect(ref.mimeType).toBe('video/mp4');
    expect(ref.durationSeconds).toBe(5);
    expect(trimExecutor.trim).toHaveBeenCalledWith(
      expect.objectContaining({
        assetId: 'src-1',
        startSeconds: 1,
        endSeconds: 6,
        projectId: 'proj-1',
        shotId: 's1',
      })
    );
  });
});
