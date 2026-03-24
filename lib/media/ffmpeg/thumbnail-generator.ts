import { spawn as defaultSpawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import type { IThumbnailGenerator } from '../interfaces';
import { runFfmpeg } from './run-ffmpeg';

const DEFAULT_IMAGE_MAX_WIDTH = 320;
const DEFAULT_VIDEO_TS = 0;

/**
 * FFmpeg-backed {@link IThumbnailGenerator}. Writes JPEG stills.
 */
export class FFmpegThumbnailGenerator implements IThumbnailGenerator {
  constructor(
    private readonly spawnFfmpeg: typeof defaultSpawn = defaultSpawn
  ) {}

  async forImage(
    inputPath: string,
    outputPath: string,
    options?: { maxWidth?: number; signal?: AbortSignal }
  ): Promise<void> {
    const maxW = options?.maxWidth ?? DEFAULT_IMAGE_MAX_WIDTH;
    const dir = path.dirname(outputPath);
    await fs.mkdir(dir, { recursive: true });

    const vf = `scale='min(iw\\,${maxW}):-1:force_original_aspect_ratio=decrease`;
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      inputPath,
      '-vf',
      vf,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      outputPath,
    ];
    await runFfmpeg(args, options?.signal, this.spawnFfmpeg);
  }

  async forVideo(
    inputPath: string,
    outputPath: string,
    options?: { timestampSeconds?: number; signal?: AbortSignal }
  ): Promise<void> {
    const ts = options?.timestampSeconds ?? DEFAULT_VIDEO_TS;
    const dir = path.dirname(outputPath);
    await fs.mkdir(dir, { recursive: true });

    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-ss',
      String(ts),
      '-i',
      inputPath,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      outputPath,
    ];
    await runFfmpeg(args, options?.signal, this.spawnFfmpeg);
  }
}
