import { spawn as defaultSpawn } from 'child_process';
import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { IVideoProcessor, VideoProcessorRunOptions } from '../interfaces';
import { runFfmpeg } from './run-ffmpeg';

/** Escape a path for the ffmpeg concat demuxer `file '...'` line. */
export function escapeConcatFilePath(filePath: string): string {
  const abs = path.resolve(filePath);
  const escaped = abs.replace(/'/g, "'\\''");
  return `'${escaped}'`;
}

/**
 * FFmpeg-backed {@link IVideoProcessor}. Requires `ffmpeg` on PATH.
 *
 * @param spawnFfmpeg — inject for tests; defaults to `child_process.spawn`.
 */
export class FFmpegVideoProcessor implements IVideoProcessor {
  constructor(
    private readonly spawnFfmpeg: typeof defaultSpawn = defaultSpawn
  ) {}

  async trim(
    inputPath: string,
    startSeconds: number,
    endSeconds: number,
    outputPath: string,
    options?: VideoProcessorRunOptions
  ): Promise<void> {
    const duration = endSeconds - startSeconds;
    const dir = path.dirname(outputPath);
    await fs.mkdir(dir, { recursive: true });

    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      inputPath,
      '-ss',
      String(startSeconds),
      '-t',
      String(duration),
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-c:a',
      'aac',
      outputPath,
    ];

    await runFfmpeg(args, options?.signal, this.spawnFfmpeg);
  }

  async append(
    inputPaths: string[],
    outputPath: string,
    options?: VideoProcessorRunOptions
  ): Promise<void> {
    if (inputPaths.length === 0) {
      throw new Error('append requires at least one input path');
    }

    const dir = path.dirname(outputPath);
    await fs.mkdir(dir, { recursive: true });

    if (inputPaths.length === 1) {
      await fs.copyFile(inputPaths[0], outputPath);
      return;
    }

    const listPath = path.join(os.tmpdir(), `ve-concat-${randomUUID()}.txt`);
    const body =
      inputPaths.map((p) => `file ${escapeConcatFilePath(p)}`).join('\n') + '\n';
    await fs.writeFile(listPath, body, 'utf8');

    try {
      const args = [
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-c:a',
        'aac',
        outputPath,
      ];
      await runFfmpeg(args, options?.signal, this.spawnFfmpeg);
    } finally {
      await fs.unlink(listPath).catch(() => {});
    }
  }

  async extractFrame(
    inputPath: string,
    timestampSeconds: number,
    outputPath: string,
    options?: VideoProcessorRunOptions
  ): Promise<void> {
    const dir = path.dirname(outputPath);
    await fs.mkdir(dir, { recursive: true });

    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-ss',
      String(timestampSeconds),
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

  /**
   * Re-encode to H.264, strip audio, aspect-preserving fit within width×height (default 426×240).
   */
  async downscale(
    inputPath: string,
    outputPath: string,
    options?: {
      width?: number;
      height?: number;
      fps?: number;
      signal?: AbortSignal;
    }
  ): Promise<void> {
    const w = options?.width ?? 426;
    const h = options?.height ?? 240;
    const dir = path.dirname(outputPath);
    await fs.mkdir(dir, { recursive: true });

    const vf = `scale=min(iw\\,${w}):min(ih\\,${h}):force_original_aspect_ratio=decrease`;
    const args = [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-i',
      inputPath,
      '-vf',
      vf,
      '-c:v',
      'libx264',
      '-preset',
      'fast',
      '-an',
    ];
    if (options?.fps !== undefined && options.fps > 0) {
      args.push('-r', String(options.fps));
    }
    args.push(outputPath);

    await runFfmpeg(args, options?.signal, this.spawnFfmpeg);
  }
}
