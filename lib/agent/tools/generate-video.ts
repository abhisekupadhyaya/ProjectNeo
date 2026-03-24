import type { Project } from '@/lib/store/interfaces';
import type { IToolFactory } from '@/lib/tools/interfaces';

/** LLM-facing args for `generate_video`. */
export type GenerateVideoToolArgs = {
  prompt: string;
  startImageAssetId: string;
  endImageAssetId?: string;
  durationSeconds?: number;
};

export type GenerateVideoToolResult = {
  assetId: string;
  assetType: 'video';
  durationSeconds?: number;
  thumbnailUrl?: string;
};

/**
 * Maps tool args to {@link IVideoGenerator} using the project's configured video model.
 */
export async function executeGenerateVideo(
  factory: IToolFactory,
  project: Pick<Project, 'id' | 'videoModelId'>,
  args: GenerateVideoToolArgs,
  options?: { signal?: AbortSignal }
): Promise<GenerateVideoToolResult> {
  const gen = factory.getVideoGenerator(project.videoModelId);
  const { assetId, durationSeconds } = await gen.generate({
    prompt: args.prompt,
    startImageId: args.startImageAssetId,
    endImageId: args.endImageAssetId,
    durationSeconds: args.durationSeconds,
    projectId: project.id,
    signal: options?.signal,
  });
  return {
    assetId,
    assetType: 'video',
    durationSeconds,
  };
}
