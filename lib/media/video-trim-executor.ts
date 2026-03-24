import { randomUUID } from 'crypto';
import { readFile, unlink } from 'fs/promises';
import os from 'os';
import path from 'path';
import type { IConfigLoader } from '@/lib/config/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import { AssetNotFoundError } from '@/lib/store/json/asset-store';
import { assertAssetInProject } from './asset-project';
import type {
  IThumbnailGenerator,
  IVideoProcessor,
  IVideoTrimExecutor,
} from './interfaces';
import { persistAssetThumbnail } from './persist-asset-thumbnail';

export type VideoExecutorMediaExtras = {
  thumbnails: IThumbnailGenerator;
  config: IConfigLoader;
};

export class VideoTrimExecutor implements IVideoTrimExecutor {
  constructor(
    private readonly assetStore: IAssetStore,
    private readonly videoProcessor: IVideoProcessor,
    private readonly mediaExtras?: VideoExecutorMediaExtras
  ) {}

  async trim(params: {
    assetId: string;
    startSeconds: number;
    endSeconds: number;
    projectId: string;
    shotId?: string;
    reason?: string;
    signal?: AbortSignal;
  }): Promise<{ assetId: string; durationSeconds: number }> {
    const {
      assetId,
      startSeconds,
      endSeconds,
      projectId,
      shotId,
      reason,
      signal,
    } = params;

    if (
      !Number.isFinite(startSeconds) ||
      !Number.isFinite(endSeconds) ||
      startSeconds < 0 ||
      endSeconds <= startSeconds
    ) {
      throw new Error(
        `trim requires 0 ≤ startSeconds < endSeconds; got start=${startSeconds}, end=${endSeconds}`
      );
    }

    const durationSeconds = endSeconds - startSeconds;

    const source = await this.assetStore.getById(assetId);
    if (!source) {
      throw new AssetNotFoundError(assetId);
    }
    if (source.type !== 'video') {
      throw new Error(
        `trim_video requires a video asset; got type "${source.type}" for ${assetId}`
      );
    }
    assertAssetInProject(source, projectId);

    const sourcePath = await this.assetStore.getMediaPath(assetId);

    const metadata: Record<string, unknown> = {
      sourceVideoId: assetId,
      startTime: startSeconds,
      endTime: endSeconds,
    };
    if (shotId !== undefined) metadata.shotId = shotId;
    if (reason !== undefined) metadata.reason = reason;

    const created = await this.assetStore.create({
      projectId,
      type: 'video',
      source: 'trimmed',
      shotId,
      metadata,
    });

    const tempOut = path.join(os.tmpdir(), `ve-trim-${randomUUID()}.mp4`);
    try {
      await this.videoProcessor.trim(
        sourcePath,
        startSeconds,
        endSeconds,
        tempOut,
        { signal }
      );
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
            `[VideoTrimExecutor] thumbnail failed for ${created.id}:`,
            err
          );
        }
      }
    } finally {
      await unlink(tempOut).catch(() => {});
    }

    return { assetId: created.id, durationSeconds };
  }
}
