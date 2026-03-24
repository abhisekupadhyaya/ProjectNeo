import type { MediaRef } from '@/lib/llm/media-ref';
import type { IVideoAppendExecutor } from '@/lib/media/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';

/** LLM-facing args for `append_videos`. */
export type AppendVideosToolArgs = {
  assetIds: string[];
};

export type AppendVideosToolDeps = {
  assetStore: IAssetStore;
  appendExecutor: IVideoAppendExecutor;
  projectId: string;
  shotIds?: string[];
  signal?: AbortSignal;
};

export async function executeAppendVideos(
  deps: AppendVideosToolDeps,
  args: AppendVideosToolArgs
): Promise<MediaRef> {
  const result = await deps.appendExecutor.append({
    assetIds: args.assetIds,
    projectId: deps.projectId,
    shotIds: deps.shotIds,
    signal: deps.signal,
  });

  const mediaPath = await deps.assetStore.getMediaPath(result.assetId);
  return {
    assetId: result.assetId,
    assetType: 'video',
    path: mediaPath,
    mimeType: 'video/mp4',
    durationSeconds: result.durationSeconds,
  };
}
