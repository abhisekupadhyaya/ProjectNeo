import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IConfigLoader } from '@/lib/config/interfaces';
import type { IModelRegistry } from '@/lib/models/interfaces';
import type { IReplicateClient } from '@/lib/replicate/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import { bufferToDataUri } from '@/lib/tools/adapters/media-uri';
import { WanVideoAdapter } from '@/lib/tools/adapters/wan-video';

class TmpCfg implements IConfigLoader {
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

describe('WanVideoAdapter', () => {
  it('requires startImageId', async () => {
    const adapter = new WanVideoAdapter(
      'wan-2.2-i2v-fast',
      {} as IModelRegistry,
      {} as IReplicateClient,
      {} as IAssetStore
    );
    await expect(
      adapter.generate({ prompt: 'x', projectId: 'p' })
    ).rejects.toThrow(/startImageId/);
  });
});

describe('WanVideoAdapter with store', () => {
  let dataDir: string;
  let store: JsonAssetStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-wan-'));
    store = new JsonAssetStore(new TmpCfg(dataDir));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('duplicates start as last_image when end omitted', async () => {
    const registry: IModelRegistry = {
      getById: vi.fn().mockResolvedValue({
        id: 'wan-2.2-i2v-fast',
        name: 'Wan',
        type: 'video',
        provider: 'replicate',
        providerModelId: 'wan-video/wan-2.2-i2v-fast',
      }),
      getImageModels: vi.fn(),
      getVideoModels: vi.fn(),
      getDimensionOptions: vi.fn(),
      isDimensionSupported: vi.fn(),
    };

    const run = vi.fn().mockResolvedValue('vid-1');
    const replicate: IReplicateClient = { run, cancel: vi.fn() };

    const img = await store.create({
      projectId: 'p',
      type: 'image',
      source: 'generated',
    });
    await store.saveMedia(img.id, Buffer.from('abc'), 'image/png');
    const dataUri = bufferToDataUri(Buffer.from('abc'), 'image/png');

    const adapter = new WanVideoAdapter(
      'wan-2.2-i2v-fast',
      registry,
      replicate,
      store
    );

    await adapter.generate({
      prompt: 'move',
      startImageId: img.id,
      projectId: 'p',
      width: 832,
      height: 480,
    });

    expect(run).toHaveBeenCalledWith(
      'wan-video/wan-2.2-i2v-fast',
      expect.objectContaining({
        image: dataUri,
        last_image: dataUri,
        resolution: '16:9',
      }),
      expect.anything()
    );
  });
});
