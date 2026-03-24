import { describe, expect, it, vi } from 'vitest';
import type { IModelRegistry } from '@/lib/models/interfaces';
import type { IReplicateClient } from '@/lib/replicate/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import { NanoBananaImageAdapter } from '@/lib/tools/adapters/nanobanana-image';

describe('NanoBananaImageAdapter', () => {
  it('calls replicate with providerModelId for create', async () => {
    const registry: IModelRegistry = {
      getById: vi.fn().mockResolvedValue({
        id: 'nanobanana-2',
        name: 'Nano',
        type: 'image',
        provider: 'replicate',
        providerModelId: 'google/nano-banana-2',
      }),
      getImageModels: vi.fn(),
      getVideoModels: vi.fn(),
      getDimensionOptions: vi.fn(),
      isDimensionSupported: vi.fn(),
    };

    const run = vi.fn().mockResolvedValue('asset-new');
    const replicate: IReplicateClient = { run, cancel: vi.fn() };

    const assets: IAssetStore = {
      create: vi.fn(),
      getById: vi.fn(),
      listByProjectId: vi.fn(),
      update: vi.fn(),
      getMediaPath: vi.fn(),
      saveMedia: vi.fn(),
      delete: vi.fn(),
    };

    const adapter = new NanoBananaImageAdapter(
      'nanobanana-2',
      registry,
      replicate,
      assets
    );

    const { assetId } = await adapter.generate({
      prompt: 'hello',
      projectId: 'p1',
      aspectRatio: '1:1',
    });

    expect(assetId).toBe('asset-new');
    expect(run).toHaveBeenCalledWith(
      'google/nano-banana-2',
      expect.objectContaining({
        prompt: 'hello',
        image_input: [],
        aspect_ratio: '1:1',
      }),
      expect.objectContaining({ assetType: 'image', projectId: 'p1' })
    );
    expect(assets.getById).not.toHaveBeenCalled();
  });
});
