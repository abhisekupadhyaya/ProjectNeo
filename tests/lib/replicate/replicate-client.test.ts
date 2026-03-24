import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import {
  ReplicateCanceledError,
  ReplicateClient,
  ReplicateMissingTokenError,
  ReplicatePredictionFailedError,
} from '@/lib/replicate/index';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

class TestConfig implements IConfigLoader {
  /** Pass `''` to simulate a missing token (`getReplicateApiToken` is falsy). */
  constructor(
    readonly dir: string,
    private readonly token: string | undefined = 'test-token'
  ) {}
  getDataDir(): string {
    return this.dir;
  }
  getReplicateApiToken(): string | undefined {
    const t = this.token;
    return t === '' ? undefined : t;
  }
  getGeminiApiKey(): string | undefined {
    return undefined;
  }
  getConfigDir(): string {
    return path.join(this.dir, 'config');
  }
}

describe('ReplicateClient', () => {
  let dataDir: string;
  let store: JsonAssetStore;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-repl-'));
    store = new JsonAssetStore(new TestConfig(dataDir));
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('throws ReplicateMissingTokenError when token unset', async () => {
    const client = new ReplicateClient(new TestConfig(dataDir, ''), store);
    await expect(
      client.run('google/nano-banana-2', { prompt: 'x' }, {
        assetType: 'image',
        projectId: 'p1',
      })
    ).rejects.toThrow(ReplicateMissingTokenError);
  });

  it('throws when projectId missing', async () => {
    const client = new ReplicateClient(new TestConfig(dataDir), store);
    await expect(
      client.run('google/nano-banana-2', { prompt: 'x' }, {
        assetType: 'image',
      })
    ).rejects.toThrow(/projectId/);
  });

  it('polls, downloads output, creates asset', async () => {
    let pollN = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (method === 'POST' && url.includes('/predictions')) {
          return jsonResponse({
            id: 'pred-abc',
            status: 'starting',
          });
        }
        if (method === 'GET' && url.includes('/predictions/pred-abc')) {
          pollN += 1;
          if (pollN < 2) {
            return jsonResponse({ id: 'pred-abc', status: 'processing' });
          }
          return jsonResponse({
            id: 'pred-abc',
            status: 'succeeded',
            output: 'https://cdn.example/out.jpg',
          });
        }
        if (url.startsWith('https://cdn.example/out.jpg')) {
          return new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
            status: 200,
            headers: { 'Content-Type': 'image/jpeg' },
          });
        }
        return new Response('not found', { status: 404 });
      }
    );

    const client = new ReplicateClient(
      new TestConfig(dataDir),
      store,
      fetchMock as unknown as typeof fetch
    );

    const assetId = await client.run(
      'google/nano-banana-2',
      { prompt: 'cat' },
      { assetType: 'image', projectId: 'proj-1', shotId: 's1' }
    );

    const asset = await store.getById(assetId);
    expect(asset).not.toBeNull();
    expect(asset!.projectId).toBe('proj-1');
    expect(asset!.type).toBe('image');
    expect(asset!.metadata.replicatePredictionId).toBe('pred-abc');
    expect(asset!.mimeType).toBe('image/jpeg');
    expect(fetchMock).toHaveBeenCalled();
  });

  it('throws ReplicatePredictionFailedError on failed status', async () => {
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';
        if (method === 'POST' && url.includes('/predictions')) {
          return jsonResponse({ id: 'pred-fail', status: 'starting' });
        }
        if (url.includes('/predictions/pred-fail')) {
          return jsonResponse({
            id: 'pred-fail',
            status: 'failed',
            error: 'boom',
          });
        }
        return new Response('no', { status: 404 });
      }
    );

    const client = new ReplicateClient(
      new TestConfig(dataDir),
      store,
      fetchMock as unknown as typeof fetch
    );

    await expect(
      client.run('m/m', { x: 1 }, { assetType: 'video', projectId: 'p' })
    ).rejects.toThrow(ReplicatePredictionFailedError);
  });

  it('calls cancel when aborted during poll', async () => {
    const ac = new AbortController();
    let pollN = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = init?.method ?? 'GET';

        if (method === 'POST' && url.includes('/cancel')) {
          return jsonResponse({ id: 'pred-x', status: 'canceled' });
        }
        if (method === 'POST' && url.includes('/predictions')) {
          return jsonResponse({ id: 'pred-x', status: 'starting' });
        }
        if (url.includes('/predictions/pred-x')) {
          pollN += 1;
          if (pollN === 1) {
            queueMicrotask(() => ac.abort());
          }
          return jsonResponse({ id: 'pred-x', status: 'processing' });
        }
        return new Response('no', { status: 404 });
      }
    );

    const client = new ReplicateClient(
      new TestConfig(dataDir),
      store,
      fetchMock as unknown as typeof fetch
    );

    await expect(
      client.run('m/m', {}, { assetType: 'image', projectId: 'p', signal: ac.signal })
    ).rejects.toThrow(ReplicateCanceledError);

    const cancelCalls = fetchMock.mock.calls.filter(
      (c) =>
        (c[1] as RequestInit | undefined)?.method === 'POST' &&
        String(c[0]).includes('/cancel')
    );
    expect(cancelCalls.length).toBeGreaterThanOrEqual(1);
  });
});
