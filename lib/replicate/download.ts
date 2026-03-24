/**
 * Collect HTTP(S) or data: URLs from Replicate prediction output (string or nested arrays).
 */
export function collectOutputUrls(output: unknown): string[] {
  const out: string[] = [];
  const visit = (v: unknown): void => {
    if (v === null || v === undefined) return;
    if (typeof v === 'string') {
      if (v.startsWith('http://') || v.startsWith('https://') || v.startsWith('data:')) {
        out.push(v);
      }
      return;
    }
    if (Array.isArray(v)) {
      for (const x of v) visit(x);
    }
  };
  visit(output);
  return out;
}

export interface DownloadedMedia {
  buffer: Buffer;
  mimeType: string;
}

/**
 * Download remote URL or decode data URI to buffer + MIME.
 */
export async function downloadMedia(
  url: string,
  options?: { signal?: AbortSignal; fetch?: typeof fetch }
): Promise<DownloadedMedia> {
  const fetchFn = options?.fetch ?? globalThis.fetch;

  if (url.startsWith('data:')) {
    const m = /^data:([^;,]+)?(;base64)?,(.+)$/.exec(url);
    if (!m) {
      throw new Error('Invalid data URI');
    }
    const mimeType = m[1]?.trim() || 'application/octet-stream';
    const isBase64 = !!m[2];
    const data = m[3] ?? '';
    const buffer = isBase64
      ? Buffer.from(data.replace(/\s/g, ''), 'base64')
      : Buffer.from(decodeURIComponent(data), 'utf8');
    return { buffer, mimeType };
  }

  const res = await fetchFn(url, { signal: options?.signal });
  if (!res.ok) {
    throw new Error(`Failed to download output: HTTP ${res.status}`);
  }
  const mimeType =
    res.headers.get('content-type')?.split(';')[0]?.trim() || 'application/octet-stream';
  const ab = await res.arrayBuffer();
  return { buffer: Buffer.from(ab), mimeType };
}

export function fallbackMimeForAssetType(assetType: 'image' | 'video'): string {
  return assetType === 'video' ? 'video/mp4' : 'image/jpeg';
}
