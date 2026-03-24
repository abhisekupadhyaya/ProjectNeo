import type { Project } from '@/lib/store/interfaces';
import type { IToolFactory } from '@/lib/tools/interfaces';

/** LLM-facing args for `generate_image`. */
export type GenerateImageToolArgs = {
  prompt: string;
  referenceImageAssetId?: string;
  aspectRatio?: string;
};

export type GenerateImageToolResult = {
  assetId: string;
  assetType: 'image';
  thumbnailUrl?: string;
};

/**
 * Maps tool args to {@link IImageGenerator} using the project's configured image model.
 */
export async function executeGenerateImage(
  factory: IToolFactory,
  project: Pick<Project, 'id' | 'imageModelId'>,
  args: GenerateImageToolArgs,
  options?: { signal?: AbortSignal }
): Promise<GenerateImageToolResult> {
  const gen = factory.getImageGenerator(project.imageModelId);
  const { assetId } = await gen.generate({
    prompt: args.prompt,
    inputImageId: args.referenceImageAssetId,
    aspectRatio: args.aspectRatio,
    projectId: project.id,
    signal: options?.signal,
  });
  return { assetId, assetType: 'image' };
}
