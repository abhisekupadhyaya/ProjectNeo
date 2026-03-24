import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IFrameExtractExecutor } from '@/lib/media/interfaces';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import { executeExtractFrame } from '@/lib/agent/tools/extract-frame';

describe('executeExtractFrame', () => {
  let dataDir: string;
  let assetStore: JsonAssetStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-ext-tool-'));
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
      type: 'image',
      source: 'extracted',
    });
    await assetStore.saveMedia(out.id, Buffer.from('jpg'), 'image/jpeg');

    const frameExtractExecutor: IFrameExtractExecutor = {
      extract: vi.fn().mockResolvedValue({ assetId: out.id }),
    };

    const ref = await executeExtractFrame(
      {
        assetStore,
        frameExtractExecutor,
        projectId: 'proj-1',
        purpose: 'continuation_frame',
      },
      { assetId: 'vid-1', timestampSeconds: 2 }
    );

    expect(ref.assetId).toBe(out.id);
    expect(ref.assetType).toBe('image');
    expect(ref.mimeType).toBe('image/jpeg');
    expect(frameExtractExecutor.extract).toHaveBeenCalledWith(
      expect.objectContaining({
        assetId: 'vid-1',
        timestampSeconds: 2,
        projectId: 'proj-1',
        purpose: 'continuation_frame',
      })
    );
  });
});
