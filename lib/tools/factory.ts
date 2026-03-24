import type {
  IImageGenerator,
  IVideoGenerator,
  IToolFactory,
  ToolFactoryDeps,
} from './interfaces';
import { NanoBananaImageAdapter } from './adapters/nanobanana-image';
import { WanVideoAdapter } from './adapters/wan-video';

/**
 * Resolves registry-backed models to Replicate-backed adapters (v1).
 */
export class ToolFactory implements IToolFactory {
  constructor(private readonly deps: ToolFactoryDeps) {}

  getImageGenerator(modelId: string): IImageGenerator {
    return new NanoBananaImageAdapter(
      modelId,
      this.deps.registry,
      this.deps.replicateClient,
      this.deps.assetStore
    );
  }

  getVideoGenerator(modelId: string): IVideoGenerator {
    return new WanVideoAdapter(
      modelId,
      this.deps.registry,
      this.deps.replicateClient,
      this.deps.assetStore
    );
  }
}
