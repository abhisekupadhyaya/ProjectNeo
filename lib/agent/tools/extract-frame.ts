import type { MediaRef } from '@/lib/llm/media-ref';
import type { IFrameExtractExecutor } from '@/lib/media/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';

/** LLM-facing args for `extract_frame`. */
export type ExtractFrameToolArgs = {
  assetId: string;
  timestampSeconds: number;
};

export type ExtractFrameToolDeps = {
  assetStore: IAssetStore;
  frameExtractExecutor: IFrameExtractExecutor;
  projectId: string;
  shotId?: string;
  purpose?: string;
  signal?: AbortSignal;
};

export async function executeExtractFrame(
  deps: ExtractFrameToolDeps,
  args: ExtractFrameToolArgs
): Promise<MediaRef> {
  const result = await deps.frameExtractExecutor.extract({
    assetId: args.assetId,
    timestampSeconds: args.timestampSeconds,
    projectId: deps.projectId,
    shotId: deps.shotId,
    ...(deps.purpose !== undefined ? { purpose: deps.purpose } : {}),
    signal: deps.signal,
  });

  const mediaPath = await deps.assetStore.getMediaPath(result.assetId);
  return {
    assetId: result.assetId,
    assetType: 'image',
    path: mediaPath,
    mimeType: 'image/jpeg',
  };
}
