import { randomUUID } from 'crypto';
import { readFile, unlink } from 'fs/promises';
import os from 'os';
import path from 'path';
import type { Asset, IAssetStore } from '@/lib/store/interfaces';
import { AssetNotFoundError } from '@/lib/store/json/asset-store';
import { assertAssetInProject } from './asset-project';
import type { IVideoAppendExecutor, IVideoProcessor } from './interfaces';
import { persistAssetThumbnail } from './persist-asset-thumbnail';
import type { VideoExecutorMediaExtras } from './video-trim-executor';

function sumDurationIfAllKnown(assets: Asset[]): number | undefined {
  let total = 0;
  for (const a of assets) {
    const d = a.metadata?.durationSeconds;
    if (typeof d !== 'number' || !Number.isFinite(d)) {
      return undefined;
    }
    total += d;
  }
  return total;
}

export class VideoAppendExecutor implements IVideoAppendExecutor {
  constructor(
    private readonly assetStore: IAssetStore,
    private readonly videoProcessor: IVideoProcessor,
    private readonly mediaExtras?: VideoExecutorMediaExtras
  ) {}

  async append(params: {
    assetIds: string[];
    projectId: string;
    shotIds?: string[];
    signal?: AbortSignal;
  }): Promise<{ assetId: string; durationSeconds?: number }> {
    const { assetIds, projectId, shotIds, signal } = params;

    if (assetIds.length === 0) {
      throw new Error('append_videos requires at least one video asset id');
    }

    const assets: Asset[] = [];
    const paths: string[] = [];

    for (const id of assetIds) {
      const asset = await this.assetStore.getById(id);
      if (!asset) {
        throw new AssetNotFoundError(id);
      }
      if (asset.type !== 'video') {
        throw new Error(
          `append_videos requires video assets; got type "${asset.type}" for ${id}`
        );
      }
      assertAssetInProject(asset, projectId);
      assets.push(asset);
      paths.push(await this.assetStore.getMediaPath(id));
    }

    const durationSeconds = sumDurationIfAllKnown(assets);

    const metadata: Record<string, unknown> = {
      sourceVideoIds: [...assetIds],
      timestamp: new Date().toISOString(),
    };
    if (shotIds !== undefined && shotIds.length > 0) {
      metadata.shotIds = shotIds;
    }

    const created = await this.assetStore.create({
      projectId,
      type: 'video',
      source: 'appended',
      metadata,
    });

    const tempOut = path.join(os.tmpdir(), `ve-append-${randomUUID()}.mp4`);
    try {
      await this.videoProcessor.append(paths, tempOut, { signal });
      const buffer = await readFile(tempOut);
      await this.assetStore.saveMedia(created.id, buffer, 'video/mp4');
      if (this.mediaExtras) {
        try {
          await persistAssetThumbnail({
            assetStore: this.assetStore,
            config: this.mediaExtras.config,
            thumbnails: this.mediaExtras.thumbnails,
            assetId: created.id,
            signal,
          });
        } catch (err) {
          console.error(
            `[VideoAppendExecutor] thumbnail failed for ${created.id}:`,
            err
          );
        }
      }
    } finally {
      await unlink(tempOut).catch(() => {});
    }

    return durationSeconds !== undefined
      ? { assetId: created.id, durationSeconds }
      : { assetId: created.id };
  }
}
