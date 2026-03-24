import type { IModelRegistry } from '@/lib/models/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import type { IReplicateClient } from '@/lib/replicate/interfaces';

export interface ImageGeneratorGenerateParams {
  prompt: string;
  inputImageId?: string;
  aspectRatio?: string;
  resolution?: string;
  outputFormat?: 'jpg' | 'png';
  projectId?: string;
  shotId?: string;
  signal?: AbortSignal;
}

export interface IImageGenerator {
  readonly modelId: string;
  generate(params: ImageGeneratorGenerateParams): Promise<{ assetId: string }>;
}

export interface VideoGeneratorGenerateParams {
  prompt: string;
  startImageId?: string;
  endImageId?: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
  projectId?: string;
  shotId?: string;
  signal?: AbortSignal;
}

export interface IVideoGenerator {
  readonly modelId: string;
  generate(
    params: VideoGeneratorGenerateParams
  ): Promise<{ assetId: string; durationSeconds?: number }>;
}

export interface IToolFactory {
  getImageGenerator(modelId: string): IImageGenerator;
  getVideoGenerator(modelId: string): IVideoGenerator;
}

/** Dependencies for {@link ToolFactory}. */
export interface ToolFactoryDeps {
  registry: IModelRegistry;
  replicateClient: IReplicateClient;
  assetStore: IAssetStore;
}
