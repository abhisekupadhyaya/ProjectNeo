import { randomUUID } from 'crypto';
import path from 'path';
import type { IConfigLoader } from '@/lib/config/interfaces';
import type { MediaRef } from '@/lib/llm/media-ref';
import type { IVideoProcessor } from '@/lib/media/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import { AssetNotFoundError } from '@/lib/store/json/asset-store';

/** Defaults: 240p-class downscale for inspection. */
export const READ_VIDEO_DEFAULT_MAX_WIDTH = 426;
export const READ_VIDEO_DEFAULT_MAX_HEIGHT = 240;

/** LLM-facing args for `read_video` (model-visible: assetId only). */
export type ReadVideoToolArgs = {
  assetId: string;
};

export type ReadVideoToolDeps = {
  assetStore: IAssetStore;
  videoProcessor: IVideoProcessor;
  config: IConfigLoader;
  projectId: string;
  signal?: AbortSignal;
};

/**
 * Downscales a video asset for token-efficient inspection; `MediaRef.path` is the derivative file.
 * Trace append is owned by {@link AgentRunner}.
 */
export async function executeReadVideo(
  deps: ReadVideoToolDeps,
  args: ReadVideoToolArgs
): Promise<MediaRef> {
  const maxW = READ_VIDEO_DEFAULT_MAX_WIDTH;
  const maxH = READ_VIDEO_DEFAULT_MAX_HEIGHT;

  const asset = await deps.assetStore.getById(args.assetId);
  if (!asset) {
    throw new AssetNotFoundError(args.assetId);
  }
  if (asset.type !== 'video') {
    throw new Error(
      `read_video requires a video asset; got type "${asset.type}" for ${args.assetId}`
    );
  }
  if (asset.projectId !== deps.projectId) {
    throw new Error(
      `Asset ${args.assetId} does not belong to project ${deps.projectId}`
    );
  }

  const sourcePath = await deps.assetStore.getMediaPath(args.assetId);
  const dataDir = deps.config.getDataDir();
  const derivativePath = path.join(
    dataDir,
    'media',
    'derivatives',
    `${randomUUID()}.mp4`
  );

  await deps.videoProcessor.downscale(sourcePath, derivativePath, {
    width: maxW,
    height: maxH,
    signal: deps.signal,
  });

  return {
    assetId: asset.id,
    assetType: 'video',
    path: derivativePath,
    mimeType: 'video/mp4',
  };
}
