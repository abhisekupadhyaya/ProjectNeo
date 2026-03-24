import { mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IVideoProcessor } from '@/lib/media/interfaces';
import { VideoTrimExecutor } from '@/lib/media/video-trim-executor';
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

describe('VideoTrimExecutor', () => {
  let dataDir: string;
  let assetStore: JsonAssetStore;
  let config: TmpCfg;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-trim-ex-'));
    config = new TmpCfg(dataDir);
    assetStore = new JsonAssetStore(config);
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('validates time range before loading asset', async () => {
    const trim = vi.fn();
    const videoProcessor: IVideoProcessor = {
      trim,
      append: vi.fn(),
      extractFrame: vi.fn(),
      downscale: vi.fn(),
    };
    const executor = new VideoTrimExecutor(assetStore, videoProcessor);

    await expect(
      executor.trim({
        assetId: 'any',
        startSeconds: 2,
        endSeconds: 1,
        projectId: 'p1',
      })
    ).rejects.toThrow(/startSeconds < endSeconds/);
    expect(trim).not.toHaveBeenCalled();
  });

  it('calls processor and saveMedia with trimmed output', async () => {
    const vid = await assetStore.create({
      projectId: 'proj-1',
      type: 'video',
      source: 'generated',
    });
    await assetStore.saveMedia(vid.id, Buffer.from('src'), 'video/mp4');

    const trim = vi.fn(
      async (
        inputPath: string,
        start: number,
        end: number,
        outputPath: string
      ) => {
        expect(inputPath).toContain(vid.id);
        expect(start).toBe(0);
        expect(end).toBe(2);
        await writeFile(outputPath, Buffer.from('trimmed-out'));
      }
    );

    const videoProcessor: IVideoProcessor = {
      trim,
      append: vi.fn(),
      extractFrame: vi.fn(),
      downscale: vi.fn(),
    };
    const executor = new VideoTrimExecutor(assetStore, videoProcessor);

    const result = await executor.trim({
      assetId: vid.id,
      startSeconds: 0,
      endSeconds: 2,
      projectId: 'proj-1',
    });

    expect(result).toEqual({ assetId: expect.any(String), durationSeconds: 2 });
    const saved = await assetStore.getById(result.assetId);
    expect(saved?.source).toBe('trimmed');
    expect(saved?.metadata.sourceVideoId).toBe(vid.id);
    expect(saved?.metadata.startTime).toBe(0);
    expect(saved?.metadata.endTime).toBe(2);
    const outPath = await assetStore.getMediaPath(result.assetId);
    const body = await import('fs/promises').then((fs) => fs.readFile(outPath));
    expect(body.toString()).toBe('trimmed-out');
  });
});
