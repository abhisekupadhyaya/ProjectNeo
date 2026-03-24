import { mkdtemp, mkdir, readFile, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IConfigLoader } from '@/lib/config/interfaces';
import type { IVideoProcessor } from '@/lib/media/interfaces';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import {
  executeReadVideo,
  READ_VIDEO_DEFAULT_MAX_HEIGHT,
  READ_VIDEO_DEFAULT_MAX_WIDTH,
} from '@/lib/agent/tools/read-video';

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

describe('executeReadVideo', () => {
  let dataDir: string;
  let assetStore: JsonAssetStore;
  let config: TmpCfg;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-read-vid-'));
    config = new TmpCfg(dataDir);
    assetStore = new JsonAssetStore(config);
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('downscales via processor, returns MediaRef to derivative', async () => {
    const vid = await assetStore.create({
      projectId: 'proj-1',
      type: 'video',
      source: 'generated',
    });
    await assetStore.saveMedia(vid.id, Buffer.from('fake-mp4'), 'video/mp4');

    const downscale = vi.fn(
      async (
        inputPath: string,
        outputPath: string,
        opts?: { width?: number; height?: number; signal?: AbortSignal }
      ) => {
        expect(inputPath).toBeTruthy();
        await mkdir(path.dirname(outputPath), { recursive: true });
        await writeFile(outputPath, Buffer.from('derivative'));
        expect(opts?.width).toBe(READ_VIDEO_DEFAULT_MAX_WIDTH);
        expect(opts?.height).toBe(READ_VIDEO_DEFAULT_MAX_HEIGHT);
      }
    );

    const videoProcessor: IVideoProcessor = {
      trim: vi.fn(),
      append: vi.fn(),
      extractFrame: vi.fn(),
      downscale,
    };

    const ref = await executeReadVideo(
      {
        assetStore,
        videoProcessor,
        config,
        projectId: 'proj-1',
      },
      { assetId: vid.id }
    );

    expect(ref.assetId).toBe(vid.id);
    expect(ref.assetType).toBe('video');
    expect(ref.mimeType).toBe('video/mp4');
    expect(ref.path).toContain('media/derivatives/');
    expect(ref.path.endsWith('.mp4')).toBe(true);

    const bytes = await readFile(ref.path);
    expect(bytes.toString()).toBe('derivative');

    expect(downscale).toHaveBeenCalled();
  });
});
