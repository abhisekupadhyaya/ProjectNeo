import { EventEmitter } from 'events';
import { spawn as nodeSpawn } from 'child_process';
import fs from 'fs/promises';
import { readFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import type { ChildProcess } from 'child_process';
import {
  escapeConcatFilePath,
  FFmpegVideoProcessor,
} from '@/lib/media/ffmpeg/video-processor';

describe('FFmpegVideoProcessor', () => {
  it('downscale spawns ffmpeg with aspect-preserving scale and libx264', async () => {
    const mockProc = new EventEmitter();
    Object.assign(mockProc, { stderr: new EventEmitter() });

    const spawnFfmpeg = vi.fn((): ChildProcess => {
      queueMicrotask(() => {
        mockProc.emit('close', 0);
      });
      return mockProc as unknown as ChildProcess;
    });

    const proc = new FFmpegVideoProcessor(
      spawnFfmpeg as unknown as typeof nodeSpawn
    );
    const outPath = path.join(os.tmpdir(), `ve-ffprobe-out-${Date.now()}.mp4`);
    await proc.downscale('/in/video.mp4', outPath, {
      width: 320,
      height: 180,
    });

    expect(spawnFfmpeg).toHaveBeenCalledWith(
      'ffmpeg',
      expect.arrayContaining([
        '-i',
        '/in/video.mp4',
        '-vf',
        'scale=min(iw\\,320):min(ih\\,180):force_original_aspect_ratio=decrease',
        '-c:v',
        'libx264',
        '-an',
        outPath,
      ]),
      expect.objectContaining({ stdio: ['ignore', 'ignore', 'pipe'] })
    );
  });

  it('trim spawns ffmpeg with -ss after -i and segment duration', async () => {
    const mockProc = new EventEmitter();
    Object.assign(mockProc, { stderr: new EventEmitter() });

    const spawnFfmpeg = vi.fn((): ChildProcess => {
      queueMicrotask(() => {
        mockProc.emit('close', 0);
      });
      return mockProc as unknown as ChildProcess;
    });

    const proc = new FFmpegVideoProcessor(
      spawnFfmpeg as unknown as typeof nodeSpawn
    );
    const outPath = path.join(os.tmpdir(), `ve-trim-${Date.now()}.mp4`);
    await proc.trim('/in/a.mp4', 1.5, 4.5, outPath);

    expect(spawnFfmpeg).toHaveBeenCalledWith(
      'ffmpeg',
      expect.arrayContaining([
        '-i',
        '/in/a.mp4',
        '-ss',
        '1.5',
        '-t',
        '3',
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        outPath,
      ]),
      expect.anything()
    );
  });

  it('append with one input copies file without spawning ffmpeg', async () => {
    const spawnFfmpeg = vi.fn();
    const proc = new FFmpegVideoProcessor(
      spawnFfmpeg as unknown as typeof nodeSpawn
    );
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 've-app1-'));
    const src = path.join(dir, 'a.mp4');
    const dst = path.join(dir, 'out.mp4');
    await fs.writeFile(src, Buffer.from('x'));
    try {
      await proc.append([src], dst);
      expect(spawnFfmpeg).not.toHaveBeenCalled();
      expect((await fs.readFile(dst)).toString()).toBe('x');
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('append with multiple inputs spawns concat demuxer and re-encodes', async () => {
    const mockProc = new EventEmitter();
    Object.assign(mockProc, { stderr: new EventEmitter() });

    const spawnFfmpeg = vi.fn((_cmd, args: string[]): ChildProcess => {
      const i = args.indexOf('-i');
      const listPath = args[i + 1];
      const listContent = readFileSync(listPath, 'utf8');
      expect(listContent).toContain(
        `file ${escapeConcatFilePath('/a/x.mp4')}`
      );
      expect(listContent).toContain(
        `file ${escapeConcatFilePath('/b/y.mp4')}`
      );
      queueMicrotask(() => {
        mockProc.emit('close', 0);
      });
      return mockProc as unknown as ChildProcess;
    });

    const proc = new FFmpegVideoProcessor(
      spawnFfmpeg as unknown as typeof nodeSpawn
    );
    const outPath = path.join(os.tmpdir(), `ve-append-${Date.now()}.mp4`);
    await proc.append(['/a/x.mp4', '/b/y.mp4'], outPath);

    const argv = spawnFfmpeg.mock.calls[0][1] as string[];
    expect(argv).toEqual(
      expect.arrayContaining([
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        expect.any(String),
        '-c:v',
        'libx264',
        '-c:a',
        'aac',
        outPath,
      ])
    );
  });

  it('extractFrame spawns ffmpeg with -ss and single frame', async () => {
    const mockProc = new EventEmitter();
    Object.assign(mockProc, { stderr: new EventEmitter() });

    const spawnFfmpeg = vi.fn((): ChildProcess => {
      queueMicrotask(() => {
        mockProc.emit('close', 0);
      });
      return mockProc as unknown as ChildProcess;
    });

    const proc = new FFmpegVideoProcessor(
      spawnFfmpeg as unknown as typeof nodeSpawn
    );
    const outPath = path.join(os.tmpdir(), `ve-frame-${Date.now()}.jpg`);
    await proc.extractFrame('/in/v.mp4', 12.25, outPath);

    expect(spawnFfmpeg).toHaveBeenCalledWith(
      'ffmpeg',
      expect.arrayContaining([
        '-ss',
        '12.25',
        '-i',
        '/in/v.mp4',
        '-frames:v',
        '1',
        '-q:v',
        '2',
        outPath,
      ]),
      expect.anything()
    );
  });
});

describe('escapeConcatFilePath', () => {
  it('wraps path in single quotes and escapes embedded quotes', () => {
    expect(escapeConcatFilePath("/tmp/a'b.mp4")).toMatch(/^'/);
    expect(escapeConcatFilePath("/tmp/a'b.mp4")).toContain("'\\''");
  });
});
