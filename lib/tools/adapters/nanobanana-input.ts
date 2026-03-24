/**
 * Input shape for `google/nano-banana-2` on Replicate.
 * @see https://replicate.com/google/nano-banana-2
 *
 * Fields: `prompt`, `image_input` (array of URIs), `aspect_ratio`, `resolution` (512px|1K|2K|4K), `output_format` (jpg|png).
 */

export const NANO_BANANA_ASPECT_RATIOS = [
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
] as const;

export type NanoBananaAspectRatio = (typeof NANO_BANANA_ASPECT_RATIOS)[number];

export type NanoBananaResolutionToken = '512px' | '1K' | '2K' | '4K';

/**
 * Map free-form resolution hints (e.g. from width×height or registry) to Replicate tokens.
 */
export function normalizeNanoBananaResolution(
  resolution?: string
): NanoBananaResolutionToken {
  if (!resolution?.trim()) return '1K';
  const r = resolution.trim().toLowerCase();
  if (r === '512px' || r === '1k' || r === '2k' || r === '4k') {
    const map: Record<string, NanoBananaResolutionToken> = {
      '512px': '512px',
      '1k': '1K',
      '2k': '2K',
      '4k': '4K',
    };
    return map[r] ?? '1K';
  }
  const xy = /^(\d+)\s*[x×]\s*(\d+)$/i.exec(r);
  if (xy) {
    const max = Math.max(parseInt(xy[1]!, 10), parseInt(xy[2]!, 10));
    if (max <= 512) return '512px';
    if (max <= 1024) return '1K';
    if (max <= 2048) return '2K';
    return '4K';
  }
  return '1K';
}

export function isNanoBananaAspectRatio(s: string): s is NanoBananaAspectRatio {
  return (NANO_BANANA_ASPECT_RATIOS as readonly string[]).includes(s);
}

export function buildNanoBananaInput(params: {
  prompt: string;
  /** Data or HTTPS URIs; empty = text-to-image only. */
  referenceImageUris: string[];
  aspectRatio?: string;
  resolution?: string;
  outputFormat?: 'jpg' | 'png';
}): Record<string, unknown> {
  const refs = params.referenceImageUris;
  const aspect = params.aspectRatio && isNanoBananaAspectRatio(params.aspectRatio)
    ? params.aspectRatio
    : undefined;

  const input: Record<string, unknown> = {
    prompt: params.prompt,
    image_input: refs,
    resolution: normalizeNanoBananaResolution(params.resolution),
    output_format: params.outputFormat ?? 'jpg',
  };

  if (refs.length > 0) {
    input.aspect_ratio = aspect ?? 'match_input_image';
  } else {
    input.aspect_ratio = aspect ?? '1:1';
  }

  return input;
}
