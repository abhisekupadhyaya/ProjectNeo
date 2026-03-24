import { readFile } from 'fs/promises';
import type { MediaRef } from '@/lib/llm/media-ref';

/** Load base64 for adapter inlineData; uses `ref.bytes` when present. */
export async function loadMediaAsBase64(ref: MediaRef): Promise<string> {
  if (ref.bytes?.length) {
    return ref.bytes.toString('base64');
  }
  const buf = await readFile(ref.path);
  return buf.toString('base64');
}
