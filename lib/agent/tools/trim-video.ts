import type { MediaRef } from '@/lib/llm/media-ref';
import type { IVideoTrimExecutor } from '@/lib/media/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';

/** LLM-facing args for `trim_video`. */
export type TrimVideoToolArgs = {
  assetId: string;
  startSeconds: number;
  endSeconds: number;
};

export type TrimVideoToolDeps = {
  assetStore: IAssetStore;
  trimExecutor: IVideoTrimExecutor;
  projectId: string;
  shotId?: string;
  /** Optional provenance; not in LLM schema, supplied by runtime. */
  reason?: string;
  signal?: AbortSignal;
};

export async function executeTrimVideo(
  deps: TrimVideoToolDeps,
  args: TrimVideoToolArgs
): Promise<MediaRef> {
  const result = await deps.trimExecutor.trim({
    assetId: args.assetId,
    startSeconds: args.startSeconds,
    endSeconds: args.endSeconds,
    projectId: deps.projectId,
    shotId: deps.shotId,
    reason: deps.reason,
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
