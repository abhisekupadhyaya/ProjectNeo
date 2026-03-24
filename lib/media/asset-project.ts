import type { Asset } from '@/lib/store/interfaces';

export function assertAssetInProject(asset: Asset, projectId: string): void {
  if (asset.projectId !== projectId) {
    throw new Error(
      `Asset ${asset.id} does not belong to project ${projectId}`
    );
  }
}
