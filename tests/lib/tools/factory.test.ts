import { describe, expect, it, vi } from 'vitest';
import type { IModelRegistry } from '@/lib/models/interfaces';
import type { IReplicateClient } from '@/lib/replicate/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import { ToolFactory } from '@/lib/tools/factory';

describe('ToolFactory', () => {
  it('returns adapters bound to model ids', () => {
    const registry = {} as IModelRegistry;
    const replicate = { run: vi.fn(), cancel: vi.fn() } as IReplicateClient;
    const assets = {} as IAssetStore;

    const factory = new ToolFactory({ registry, replicateClient: replicate, assetStore: assets });

    expect(factory.getImageGenerator('nanobanana-2').modelId).toBe('nanobanana-2');
    expect(factory.getVideoGenerator('wan-2.2-i2v-fast').modelId).toBe('wan-2.2-i2v-fast');
  });
});
