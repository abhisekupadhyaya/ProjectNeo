import { mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IVideoProcessor } from '@/lib/media/interfaces';
import { FrameExtractExecutor } from '@/lib/media/frame-extract-executor';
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

describe('FrameExtractExecutor', () => {
  let dataDir: string;
  let assetStore: JsonAssetStore;
  let config: TmpCfg;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-frame-ex-'));
    config = new TmpCfg(dataDir);
    assetStore = new JsonAssetStore(config);
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('rejects negative timestamp', async () => {
    const extractFrame = vi.fn();
    const videoProcessor: IVideoProcessor = {
      trim: vi.fn(),
      append: vi.fn(),
      extractFrame,
      downscale: vi.fn(),
    };
    const executor = new FrameExtractExecutor(assetStore, videoProcessor);

    await expect(
      executor.extract({
        assetId: 'x',
        timestampSeconds: -1,
        projectId: 'p1',
      })
    ).rejects.toThrow(/timestampSeconds/);
    expect(extractFrame).not.toHaveBeenCalled();
  });

  it('extracts frame to new image asset', async () => {
    const vid = await assetStore.create({
      projectId: 'proj-1',
      type: 'video',
      source: 'generated',
    });
    await assetStore.saveMedia(vid.id, Buffer.from('vid'), 'video/mp4');

    const extractFrame = vi.fn(
      async (inputPath: string, ts: number, outputPath: string) => {
        expect(inputPath).toContain(vid.id);
        expect(ts).toBe(3.25);
        await writeFile(outputPath, Buffer.from('jpeg-bytes'));
      }
    );

    const videoProcessor: IVideoProcessor = {
      trim: vi.fn(),
      append: vi.fn(),
      extractFrame,
      downscale: vi.fn(),
    };
    const executor = new FrameExtractExecutor(assetStore, videoProcessor);

    const result = await executor.extract({
      assetId: vid.id,
      timestampSeconds: 3.25,
      projectId: 'proj-1',
    });

    expect(result.assetId).toBeTruthy();
    const saved = await assetStore.getById(result.assetId);
    expect(saved?.type).toBe('image');
    expect(saved?.source).toBe('extracted');
    expect(saved?.metadata.sourceVideoId).toBe(vid.id);
    expect(saved?.metadata.timestamp).toBe(3.25);
    const imgPath = await assetStore.getMediaPath(result.assetId);
    const body = await import('fs/promises').then((fs) => fs.readFile(imgPath));
    expect(body.toString()).toBe('jpeg-bytes');
  });
});
