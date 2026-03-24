/**
 * Input shape for `wan-video/wan-2.2-i2v-fast` on Replicate.
 * @see https://replicate.com/wan-video/wan-2.2-i2v-fast
 *
 * We pass `image` and optional `last_image` as URIs (data: or https:).
 * `num_frames` controls length (default 81, max 121); `resolution` uses 480p / 16:9 / 9:16 style tokens.
 */

const WAN_DEFAULT_FPS = 16;
const WAN_MIN_FRAMES = 81;
const WAN_MAX_FRAMES = 121;

/**
 * When `endImageUri` is omitted, pass the same URI as `last_image` as `startImageUri`
 * so two-frame models still receive two references (product: best-effort continuity).
 */
export function buildWan22I2vFastInput(params: {
  prompt: string;
  startImageUri: string;
  lastImageUri: string;
  durationSeconds?: number;
  width?: number;
  height?: number;
}): Record<string, unknown> {
  const rawFrames =
    params.durationSeconds != null
      ? Math.round(params.durationSeconds * WAN_DEFAULT_FPS)
      : WAN_MIN_FRAMES;
  const num_frames = Math.min(
    WAN_MAX_FRAMES,
    Math.max(WAN_MIN_FRAMES, rawFrames)
  );

  let resolution: string = '480p';
  if (
    params.width !== undefined &&
    params.height !== undefined &&
    params.width > 0 &&
    params.height > 0
  ) {
    resolution = params.width >= params.height ? '16:9' : '9:16';
  }

  return {
    prompt: params.prompt,
    image: params.startImageUri,
    last_image: params.lastImageUri,
    num_frames,
    resolution,
  };
}

export function durationSecondsFromWanFrames(numFrames: number): number {
  return numFrames / WAN_DEFAULT_FPS;
}
