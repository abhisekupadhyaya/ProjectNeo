import { randomUUID } from 'crypto';
import { readFile, unlink } from 'fs/promises';
import os from 'os';
import path from 'path';
import type { IAssetStore } from '@/lib/store/interfaces';
import { AssetNotFoundError } from '@/lib/store/json/asset-store';
import { assertAssetInProject } from './asset-project';
import type { IFrameExtractExecutor, IVideoProcessor } from './interfaces';
import { persistAssetThumbnail } from './persist-asset-thumbnail';
import type { VideoExecutorMediaExtras } from './video-trim-executor';

export class FrameExtractExecutor implements IFrameExtractExecutor {
  constructor(
    private readonly assetStore: IAssetStore,
    private readonly videoProcessor: IVideoProcessor,
    private readonly mediaExtras?: VideoExecutorMediaExtras
  ) {}

  async extract(params: {
    assetId: string;
    timestampSeconds: number;
    projectId: string;
    shotId?: string;
    purpose?: string;
    signal?: AbortSignal;
  }): Promise<{ assetId: string }> {
    const { assetId, timestampSeconds, projectId, shotId, purpose, signal } =
      params;

    if (!Number.isFinite(timestampSeconds) || timestampSeconds < 0) {
      throw new Error(
        `extract_frame requires timestampSeconds ≥ 0; got ${timestampSeconds}`
      );
    }

    const source = await this.assetStore.getById(assetId);
    if (!source) {
      throw new AssetNotFoundError(assetId);
    }
    if (source.type !== 'video') {
      throw new Error(
        `extract_frame requires a video asset; got type "${source.type}" for ${assetId}`
      );
    }
    assertAssetInProject(source, projectId);

    const sourcePath = await this.assetStore.getMediaPath(assetId);

    const metadata: Record<string, unknown> = {
      sourceVideoId: assetId,
      timestamp: timestampSeconds,
    };
    if (shotId !== undefined) metadata.shotId = shotId;
    if (purpose !== undefined) metadata.purpose = purpose;

    const created = await this.assetStore.create({
      projectId,
      type: 'image',
      source: 'extracted',
      shotId,
      metadata,
    });

    const tempOut = path.join(os.tmpdir(), `ve-frame-${randomUUID()}.jpg`);
    try {
      await this.videoProcessor.extractFrame(
        sourcePath,
        timestampSeconds,
        tempOut,
        { signal }
      );
      const buffer = await readFile(tempOut);
      await this.assetStore.saveMedia(created.id, buffer, 'image/jpeg');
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
            `[FrameExtractExecutor] thumbnail failed for ${created.id}:`,
            err
          );
        }
      }
    } finally {
      await unlink(tempOut).catch(() => {});
    }

    return { assetId: created.id };
  }
}
