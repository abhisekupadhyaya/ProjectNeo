import fs from 'fs/promises';
import path from 'path';
import type { IConfigLoader } from '@/lib/config/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import type { IThumbnailGenerator } from './interfaces';

/** Relative to {@link IConfigLoader.getDataDir} (for v1; HTTP serving deferred). */
export function thumbnailRelativeKey(assetId: string): string {
  return `thumbnails/${assetId}.jpg`;
}

/**
 * After `saveMedia`, write `media/thumbnails/{assetId}.jpg` and set `Asset.thumbnailUrl`.
 */
export async function persistAssetThumbnail(params: {
  assetStore: IAssetStore;
  config: IConfigLoader;
  thumbnails: IThumbnailGenerator;
  assetId: string;
  signal?: AbortSignal;
}): Promise<void> {
  const { assetStore, config, thumbnails, assetId, signal } = params;
  const dataDir = config.getDataDir();
  const outDir = path.join(dataDir, 'media', 'thumbnails');
  await fs.mkdir(outDir, { recursive: true });
  const outPath = path.join(outDir, `${assetId}.jpg`);

  const asset = await assetStore.getById(assetId);
  if (!asset) {
    return;
  }

  const mediaPath = await assetStore.getMediaPath(assetId);
  if (asset.type === 'image') {
    await thumbnails.forImage(mediaPath, outPath, { maxWidth: 320, signal });
  } else {
    await thumbnails.forVideo(mediaPath, outPath, {
      timestampSeconds: 0,
      signal,
    });
  }

  await assetStore.update(assetId, {
    thumbnailUrl: thumbnailRelativeKey(assetId),
  });
}
