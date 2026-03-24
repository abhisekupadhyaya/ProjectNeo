import { mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IVideoProcessor } from '@/lib/media/interfaces';
import { VideoAppendExecutor } from '@/lib/media/video-append-executor';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import type { IConfigLoader } from '@/lib/config/interfaces';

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

describe('VideoAppendExecutor', () => {
  let dataDir: string;
  let assetStore: JsonAssetStore;
  let config: TmpCfg;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-app-ex-'));
    config = new TmpCfg(dataDir);
    assetStore = new JsonAssetStore(config);
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('rejects empty assetIds', async () => {
    const append = vi.fn();
    const videoProcessor: IVideoProcessor = {
      trim: vi.fn(),
      append,
      extractFrame: vi.fn(),
      downscale: vi.fn(),
    };
    const executor = new VideoAppendExecutor(assetStore, videoProcessor);

    await expect(
      executor.append({ assetIds: [], projectId: 'p1' })
    ).rejects.toThrow(/at least one/);
    expect(append).not.toHaveBeenCalled();
  });

  it('concatenates in order and returns durationSeconds when all inputs have it', async () => {
    const a = await assetStore.create({
      projectId: 'proj-1',
      type: 'video',
      source: 'generated',
      metadata: { durationSeconds: 1.5 },
    });
    await assetStore.saveMedia(a.id, Buffer.from('a'), 'video/mp4');
    const b = await assetStore.create({
      projectId: 'proj-1',
      type: 'video',
      source: 'generated',
      metadata: { durationSeconds: 2.5 },
    });
    await assetStore.saveMedia(b.id, Buffer.from('b'), 'video/mp4');

    const append = vi.fn(
      async (inputPaths: string[], outputPath: string) => {
        expect(inputPaths).toHaveLength(2);
        expect(inputPaths[0]).toContain(a.id);
        expect(inputPaths[1]).toContain(b.id);
        await writeFile(outputPath, Buffer.from('joined'));
      }
    );

    const videoProcessor: IVideoProcessor = {
      trim: vi.fn(),
      append,
      extractFrame: vi.fn(),
      downscale: vi.fn(),
    };
    const executor = new VideoAppendExecutor(assetStore, videoProcessor);

    const result = await executor.append({
      assetIds: [a.id, b.id],
      projectId: 'proj-1',
    });

    expect(result).toEqual({
      assetId: expect.any(String),
      durationSeconds: 4,
    });
    const saved = await assetStore.getById(result.assetId);
    expect(saved?.source).toBe('appended');
    expect(saved?.metadata.sourceVideoIds).toEqual([a.id, b.id]);
  });

  it('omits durationSeconds when any input lacks duration metadata', async () => {
    const a = await assetStore.create({
      projectId: 'proj-1',
      type: 'video',
      source: 'generated',
    });
    await assetStore.saveMedia(a.id, Buffer.from('a'), 'video/mp4');

    const append = vi.fn(
      async (_paths: string[], outputPath: string) => {
        await writeFile(outputPath, Buffer.from('x'));
      }
    );

    const videoProcessor: IVideoProcessor = {
      trim: vi.fn(),
      append,
      extractFrame: vi.fn(),
      downscale: vi.fn(),
    };
    const executor = new VideoAppendExecutor(assetStore, videoProcessor);

    const result = await executor.append({
      assetIds: [a.id],
      projectId: 'proj-1',
    });

    expect(result.durationSeconds).toBeUndefined();
  });
});
