import { EventEmitter } from 'events';
import { spawn as nodeSpawn } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import type { ChildProcess } from 'child_process';
import { FFmpegThumbnailGenerator } from '@/lib/media/ffmpeg/thumbnail-generator';

describe('FFmpegThumbnailGenerator', () => {
  it('forVideo spawns ffmpeg with -ss and single frame', async () => {
    const mockProc = new EventEmitter();
    Object.assign(mockProc, { stderr: new EventEmitter() });

    const spawnFfmpeg = vi.fn((): ChildProcess => {
      queueMicrotask(() => {
        mockProc.emit('close', 0);
      });
      return mockProc as unknown as ChildProcess;
    });

    const gen = new FFmpegThumbnailGenerator(
      spawnFfmpeg as unknown as typeof nodeSpawn
    );
    const out = path.join(os.tmpdir(), `ve-thumb-${Date.now()}.jpg`);
    await gen.forVideo('/in/v.mp4', out, { timestampSeconds: 1.5 });

    expect(spawnFfmpeg).toHaveBeenCalledWith(
      'ffmpeg',
      expect.arrayContaining([
        '-ss',
        '1.5',
        '-i',
        '/in/v.mp4',
        '-frames:v',
        '1',
        out,
      ]),
      expect.any(Object)
    );
  });

  it('forImage spawns ffmpeg with scale filter', async () => {
    const mockProc = new EventEmitter();
    Object.assign(mockProc, { stderr: new EventEmitter() });

    const spawnFfmpeg = vi.fn((): ChildProcess => {
      queueMicrotask(() => {
        mockProc.emit('close', 0);
      });
      return mockProc as unknown as ChildProcess;
    });

    const gen = new FFmpegThumbnailGenerator(
      spawnFfmpeg as unknown as typeof nodeSpawn
    );
    const out = path.join(os.tmpdir(), `ve-thumb-img-${Date.now()}.jpg`);
    await gen.forImage('/in/x.png', out, { maxWidth: 200 });

    const args = spawnFfmpeg.mock.calls[0]![1] as string[];
    expect(args).toContain('-vf');
    const vfIdx = args.indexOf('-vf');
    expect(args[vfIdx + 1]).toContain('200');
    expect(args).toContain(out);
  });

  it('writes JPEG for real PNG when ffmpeg is available', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 've-thumb-real-'));
    const pngPath = path.join(dir, 'src.png');
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );
    await fs.writeFile(pngPath, tinyPng);

    const outPath = path.join(dir, 'out.jpg');
    const gen = new FFmpegThumbnailGenerator();
    await gen.forImage(pngPath, outPath);

    const st = await fs.stat(outPath);
    expect(st.size).toBeGreaterThan(0);
  });
});
