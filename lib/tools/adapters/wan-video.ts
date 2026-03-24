import { readFile } from 'fs/promises';
import path from 'path';
import type { IModelRegistry } from '@/lib/models/interfaces';
import type { IReplicateClient } from '@/lib/replicate/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import { AssetNotFoundError } from '@/lib/store/json/asset-store';
import type { IVideoGenerator, VideoGeneratorGenerateParams } from '../interfaces';
import { bufferToDataUri } from './media-uri';
import {
  buildWan22I2vFastInput,
  durationSecondsFromWanFrames,
} from './wan-input';

export class WanVideoAdapter implements IVideoGenerator {
  readonly modelId: string;

  constructor(
    modelId: string,
    private readonly registry: IModelRegistry,
    private readonly replicate: IReplicateClient,
    private readonly assets: IAssetStore
  ) {
    this.modelId = modelId;
  }

  async generate(
    params: VideoGeneratorGenerateParams
  ): Promise<{ assetId: string; durationSeconds?: number }> {
    if (!params.startImageId?.trim()) {
      throw new Error('WanVideoAdapter.generate requires startImageId');
    }

    const def = await this.registry.getById(this.modelId);
    if (!def) {
      throw new Error(`Unknown video model id: ${this.modelId}`);
    }
    if (def.type !== 'video') {
      throw new Error(`Model ${this.modelId} is not a video model`);
    }
    if (def.provider !== 'replicate' || !def.providerModelId?.trim()) {
      throw new Error(
        `Model ${this.modelId} must use provider "replicate" with providerModelId`
      );
    }

    const startUri = await this.imageAssetToDataUri(params.startImageId.trim());
    const lastUri = params.endImageId?.trim()
      ? await this.imageAssetToDataUri(params.endImageId.trim())
      : startUri;

    const input = buildWan22I2vFastInput({
      prompt: params.prompt,
      startImageUri: startUri,
      lastImageUri: lastUri,
      durationSeconds: params.durationSeconds,
      width: params.width,
      height: params.height,
    });

    const numFrames = input.num_frames as number;
    const impliedDuration = durationSecondsFromWanFrames(numFrames);

    const assetId = await this.replicate.run(def.providerModelId, input, {
      assetType: 'video',
      projectId: params.projectId,
      shotId: params.shotId,
      signal: params.signal,
      metadata: {
        videoModelId: this.modelId,
        prompt: params.prompt,
        startImageId: params.startImageId,
        endImageId: params.endImageId,
        num_frames: numFrames,
      },
    });

    return {
      assetId,
      durationSeconds: impliedDuration,
    };
  }

  private async imageAssetToDataUri(assetId: string): Promise<string> {
    const ref = await this.assets.getById(assetId);
    if (!ref) {
      throw new AssetNotFoundError(assetId);
    }
    if (ref.type !== 'image') {
      throw new Error(`Asset ${assetId} must be an image for i2v, got ${ref.type}`);
    }
    const mediaPath = await this.assets.getMediaPath(assetId);
    const buf = await readFile(mediaPath);
    const mime =
      ref.mimeType?.split(';')[0]?.trim() ||
      mimeFromFilePath(mediaPath) ||
      'image/jpeg';
    return bufferToDataUri(buf, mime);
  }
}

function mimeFromFilePath(filePath: string): string | undefined {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return undefined;
}
