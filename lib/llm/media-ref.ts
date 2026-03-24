/**
 * Provider-neutral media handle for tool results and LLM adapter injection.
 * For `read_video`, `path` points at the downscaled derivative; `assetId` is the source asset.
 */
export interface MediaRef {
  assetId: string;
  assetType: 'image' | 'video';
  path: string;
  mimeType: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  /** Omit from trace JSON; optional for adapters that need in-memory payloads. */
  bytes?: Buffer;
}

/**
 * JSON-safe shape for `TraceToolCall.outputs`. Strips `bytes` and avoids absolute paths when possible.
 * Pass `dataDir` so paths under the data root become `pathRelativeToDataDir`; otherwise only `pathBasename`.
 */
export function serializeMediaRefForTrace(
  ref: MediaRef,
  options?: { dataDir: string }
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    assetId: ref.assetId,
    assetType: ref.assetType,
    mimeType: ref.mimeType,
  };
  if (ref.width !== undefined) out.width = ref.width;
  if (ref.height !== undefined) out.height = ref.height;
  if (ref.durationSeconds !== undefined) {
    out.durationSeconds = ref.durationSeconds;
  }

  const dataDir = options?.dataDir?.replace(/\/$/, '');
  if (dataDir && ref.path.startsWith(dataDir)) {
    const rel = ref.path.slice(dataDir.length).replace(/^\//, '');
    out.pathRelativeToDataDir = rel;
  } else {
    out.pathBasename = ref.path.split(/[/\\]/).pop() ?? ref.path;
  }

  return out;
}
