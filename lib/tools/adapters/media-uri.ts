/**
 * Encode bytes as a data URI for Replicate `image` / `image_input` / `last_image` fields.
 * Prefer Replicate Files API for very large payloads; data URIs are fine for typical keyframes.
 */
export function bufferToDataUri(buffer: Buffer, mimeType: string): string {
  const base = mimeType.split(';')[0].trim();
  return `data:${base};base64,${buffer.toString('base64')}`;
}
