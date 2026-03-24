export type ReplicateAssetType = 'image' | 'video';

export interface ReplicateRunOptions {
  assetType: ReplicateAssetType;
  projectId?: string;
  shotId?: string;
  signal?: AbortSignal;
  /** Wall-clock cap in milliseconds; polling stops and cancel is attempted. */
  timeout?: number;
  /** Merged into `Asset.metadata` on create (alongside standard Replicate fields). */
  metadata?: Record<string, unknown>;
}

/**
 * Shared Replicate prediction runner: creates prediction, polls until terminal,
 * downloads output, persists via {@link IAssetStore}, returns new asset id.
 */
export interface IReplicateClient {
  run(
    modelIdentifier: string,
    input: Record<string, unknown>,
    options: ReplicateRunOptions
  ): Promise<string>;

  cancel(predictionId: string, signal?: AbortSignal): Promise<void>;
}
