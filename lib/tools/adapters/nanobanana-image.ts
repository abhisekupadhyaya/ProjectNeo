import { readFile } from 'fs/promises';
import path from 'path';
import type { IModelRegistry } from '@/lib/models/interfaces';
import type { IReplicateClient } from '@/lib/replicate/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import { AssetNotFoundError } from '@/lib/store/json/asset-store';
import type { ImageGeneratorGenerateParams, IImageGenerator } from '../interfaces';
import { buildNanoBananaInput } from './nanobanana-input';
import { bufferToDataUri } from './media-uri';

export class NanoBananaImageAdapter implements IImageGenerator {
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
    params: ImageGeneratorGenerateParams
  ): Promise<{ assetId: string }> {
    const def = await this.registry.getById(this.modelId);
    if (!def) {
      throw new Error(`Unknown image model id: ${this.modelId}`);
    }
    if (def.type !== 'image') {
      throw new Error(`Model ${this.modelId} is not an image model`);
    }
    if (def.provider !== 'replicate' || !def.providerModelId?.trim()) {
      throw new Error(
        `Model ${this.modelId} must use provider "replicate" with providerModelId`
      );
    }

    const referenceUris: string[] = [];
    if (params.inputImageId?.trim()) {
      const ref = await this.assets.getById(params.inputImageId.trim());
      if (!ref) {
        throw new AssetNotFoundError(params.inputImageId.trim());
      }
      if (ref.type !== 'image') {
        throw new Error(
          `reference asset ${params.inputImageId} must be type image, got ${ref.type}`
        );
      }
      const mediaPath = await this.assets.getMediaPath(ref.id);
      const buf = await readFile(mediaPath);
      const mime =
        ref.mimeType?.split(';')[0]?.trim() ||
        mimeFromFilePath(mediaPath) ||
        'image/jpeg';
      referenceUris.push(bufferToDataUri(buf, mime));
    }

    const input = buildNanoBananaInput({
      prompt: params.prompt,
      referenceImageUris: referenceUris,
      aspectRatio: params.aspectRatio,
      resolution: params.resolution,
      outputFormat: params.outputFormat,
    });

    const assetId = await this.replicate.run(def.providerModelId, input, {
      assetType: 'image',
      projectId: params.projectId,
      shotId: params.shotId,
      signal: params.signal,
      metadata: {
        imageModelId: this.modelId,
        prompt: params.prompt,
        inputImageId: params.inputImageId,
        aspectRatio: params.aspectRatio,
      },
    });

    return { assetId };
  }
}

function mimeFromFilePath(filePath: string): string | undefined {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return undefined;
}
