import path from 'path';
import { createDefaultAgentRunner } from '@/lib/agent/runner';
import { EnvConfigLoader } from '@/lib/config/env-config';
import { FFmpegThumbnailGenerator } from '@/lib/media/ffmpeg/thumbnail-generator';
import { FFmpegVideoProcessor } from '@/lib/media/ffmpeg/video-processor';
import {
  FrameExtractExecutor,
  VideoAppendExecutor,
  VideoTrimExecutor,
} from '@/lib/media';
import { JsonModelRegistry } from '@/lib/models/json-registry';
import { JsonExecutionQueue } from '@/lib/queue/json-execution-queue';
import { ReplicateClient } from '@/lib/replicate/replicate-client';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import { JsonProjectStore } from '@/lib/store/json/project-store';
import { JsonTraceStore } from '@/lib/store/json/trace-store';
import { ToolFactory } from '@/lib/tools/factory';

const G = globalThis as unknown as { __videoEditingAppSingleton?: AppSingleton };

export type AppSingleton = {
  config: EnvConfigLoader;
  projectStore: JsonProjectStore;
  traceStore: JsonTraceStore;
  assetStore: JsonAssetStore;
  runner: ReturnType<typeof createDefaultAgentRunner>;
  queue: JsonExecutionQueue;
};

/**
 * One shared wiring graph per Node process (Next dev HMR survives via globalThis).
 */
export function getAppSingleton(): AppSingleton {
  if (G.__videoEditingAppSingleton) {
    return G.__videoEditingAppSingleton;
  }

  const config = new EnvConfigLoader();
  const projectStore = new JsonProjectStore(config);
  const traceStore = new JsonTraceStore(config);
  const assetStore = new JsonAssetStore(config);
  const queue = new JsonExecutionQueue(config);

  const registry = new JsonModelRegistry(
    path.join(config.getConfigDir(), 'models')
  );
  const thumbnails = new FFmpegThumbnailGenerator();
  const replicate = new ReplicateClient(
    config,
    assetStore,
    globalThis.fetch,
    thumbnails
  );
  const toolFactory = new ToolFactory({
    registry,
    replicateClient: replicate,
    assetStore,
  });
  const videoProcessor = new FFmpegVideoProcessor();
  const mediaExtras = { thumbnails, config };
  const trimExecutor = new VideoTrimExecutor(
    assetStore,
    videoProcessor,
    mediaExtras
  );
  const appendExecutor = new VideoAppendExecutor(
    assetStore,
    videoProcessor,
    mediaExtras
  );
  const frameExtractExecutor = new FrameExtractExecutor(
    assetStore,
    videoProcessor,
    mediaExtras
  );

  const runner = createDefaultAgentRunner({
    projectStore,
    traceStore,
    assetStore,
    toolFactory,
    config,
    videoProcessor,
    trimExecutor,
    appendExecutor,
    frameExtractExecutor,
  });

  G.__videoEditingAppSingleton = {
    config,
    projectStore,
    traceStore,
    assetStore,
    runner,
    queue,
  };
  return G.__videoEditingAppSingleton;
}
