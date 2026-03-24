import Replicate from 'replicate';
import type { IConfigLoader } from '@/lib/config/interfaces';
import type { IAssetStore } from '@/lib/store/interfaces';
import {
  collectOutputUrls,
  downloadMedia,
  fallbackMimeForAssetType,
} from './download';
import {
  ReplicateCanceledError,
  ReplicateMissingTokenError,
  ReplicateOutputMissingError,
  ReplicatePredictionFailedError,
} from './errors';
import type { IThumbnailGenerator } from '@/lib/media/interfaces';
import { persistAssetThumbnail } from '@/lib/media/persist-asset-thumbnail';
import type { IReplicateClient, ReplicateRunOptions } from './interfaces';

const POLL_MS = 500;

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ReplicateCanceledError());
      return;
    }
    const onAbort = () => {
      clearTimeout(handle);
      signal?.removeEventListener('abort', onAbort);
      reject(new ReplicateCanceledError());
    };
    const handle = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class ReplicateClient implements IReplicateClient {
  constructor(
    private readonly config: IConfigLoader,
    private readonly assetStore: IAssetStore,
    /** Injected for tests; defaults to `globalThis.fetch`. */
    private readonly fetchImpl: typeof fetch = globalThis.fetch,
    private readonly thumbnails?: IThumbnailGenerator
  ) {}

  private createSdk(): Replicate {
    const auth = this.config.getReplicateApiToken();
    if (!auth) {
      throw new ReplicateMissingTokenError();
    }
    return new Replicate({
      auth,
      useFileOutput: false,
      fetch: this.fetchImpl,
    });
  }

  async run(
    modelIdentifier: string,
    input: Record<string, unknown>,
    options: ReplicateRunOptions
  ): Promise<string> {
    const { projectId, shotId, signal, timeout, assetType, metadata } =
      options;
    if (!projectId?.trim()) {
      throw new Error('ReplicateClient.run requires projectId');
    }

    const client = this.createSdk();
    const prediction = await client.predictions.create({
      model: modelIdentifier,
      input,
      signal,
    });

    const id = prediction.id;
    const started = Date.now();
    let current = prediction;

    const isTerminal = (s: string) =>
      s === 'succeeded' ||
      s === 'failed' ||
      s === 'canceled' ||
      s === 'aborted';

    while (!isTerminal(current.status)) {
      if (signal?.aborted) {
        await this.safeCancel(client, id, signal);
        throw new ReplicateCanceledError();
      }
      if (timeout !== undefined && Date.now() - started > timeout) {
        await this.safeCancel(client, id, signal);
        throw new Error(`Replicate prediction ${id} exceeded timeout=${timeout}ms`);
      }
      try {
        await sleep(POLL_MS, signal);
      } catch (e) {
        if (e instanceof ReplicateCanceledError) {
          await this.safeCancel(client, id, signal);
        }
        throw e;
      }
      current = await client.predictions.get(id, { signal });
    }

    if (current.status !== 'succeeded') {
      const msg =
        typeof current.error === 'string'
          ? current.error
          : JSON.stringify(current.error ?? current.status);
      throw new ReplicatePredictionFailedError(
        `Replicate prediction ${id}: ${msg}`,
        id,
        current.status,
        typeof current.logs === 'string' ? current.logs : undefined
      );
    }

    const urls = collectOutputUrls(current.output);
    if (urls.length === 0) {
      throw new ReplicateOutputMissingError(
        `Replicate prediction ${id} succeeded but output had no URL`
      );
    }

    const primaryUrl = urls[0]!;
    const { buffer, mimeType: downloadedMime } = await downloadMedia(
      primaryUrl,
      { signal, fetch: this.fetchImpl }
    );
    const mimeType =
      downloadedMime && downloadedMime !== 'application/octet-stream'
        ? downloadedMime
        : fallbackMimeForAssetType(assetType);

    const asset = await this.assetStore.create({
      projectId,
      type: assetType,
      source: 'generated',
      shotId,
      metadata: {
        replicatePredictionId: id,
        replicateModel: modelIdentifier,
        ...metadata,
      },
    });

    await this.assetStore.saveMedia(asset.id, buffer, mimeType);
    await this.assetStore.update(asset.id, {
      metadata: {
        ...asset.metadata,
        outputUrlCount: urls.length,
      },
      sizeBytes: buffer.length,
    });

    if (this.thumbnails) {
      try {
        await persistAssetThumbnail({
          assetStore: this.assetStore,
          config: this.config,
          thumbnails: this.thumbnails,
          assetId: asset.id,
          signal,
        });
      } catch (err) {
        console.error(
          `[ReplicateClient] thumbnail failed for asset ${asset.id}:`,
          err
        );
      }
    }

    return asset.id;
  }

  async cancel(predictionId: string, signal?: AbortSignal): Promise<void> {
    const client = this.createSdk();
    await client.predictions.cancel(predictionId, { signal });
  }

  private async safeCancel(
    client: Replicate,
    predictionId: string,
    signal?: AbortSignal
  ): Promise<void> {
    try {
      await client.predictions.cancel(predictionId, { signal });
    } catch {
      /* best-effort */
    }
  }
}
