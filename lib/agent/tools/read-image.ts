import type { MediaRef } from '@/lib/llm/media-ref';
import type { IAssetStore } from '@/lib/store/interfaces';
import { AssetNotFoundError } from '@/lib/store/json/asset-store';

/** LLM-facing args for `read_image`. */
export type ReadImageToolArgs = {
  assetId: string;
};

export type ReadImageToolDeps = {
  assetStore: IAssetStore;
  projectId: string;
};

/**
 * Loads an image asset for model inspection. Trace append is owned by {@link AgentRunner}.
 */
export async function executeReadImage(
  deps: ReadImageToolDeps,
  args: ReadImageToolArgs
): Promise<MediaRef> {
  const asset = await deps.assetStore.getById(args.assetId);
  if (!asset) {
    throw new AssetNotFoundError(args.assetId);
  }
  if (asset.type !== 'image') {
    throw new Error(
      `read_image requires an image asset; got type "${asset.type}" for ${args.assetId}`
    );
  }
  if (asset.projectId !== deps.projectId) {
    throw new Error(
      `Asset ${args.assetId} does not belong to project ${deps.projectId}`
    );
  }

  const mediaPath = await deps.assetStore.getMediaPath(args.assetId);
  const mimeType =
    asset.mimeType?.split(';')[0]?.trim() || 'application/octet-stream';

  return {
    assetId: asset.id,
    assetType: 'image',
    path: mediaPath,
    mimeType,
  };
}
