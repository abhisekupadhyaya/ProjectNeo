import type { ChildProcess } from 'child_process';

/** Same shape as `child_process.spawn` (injectable for tests). */
export type SpawnFfmpeg = (
  command: string,
  args: readonly string[],
  options: import('child_process').SpawnOptions
) => ChildProcess;

/**
 * Run `ffmpeg` with argv; stderr tail on failure; ENOENT → clear message; honors AbortSignal.
 */
export function runFfmpeg(
  args: string[],
  signal: AbortSignal | undefined,
  spawnFfmpeg: SpawnFfmpeg
): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawnFfmpeg('ffmpeg', args, {
      stdio: ['ignore', 'ignore', 'pipe'],
    });

    const onAbort = () => {
      proc.kill('SIGTERM');
      reject(new Error('ffmpeg canceled'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    let stderr = '';
    proc.stderr?.on('data', (d: Buffer) => {
      stderr += d.toString();
    });

    proc.on('error', (err: NodeJS.ErrnoException) => {
      signal?.removeEventListener('abort', onAbort);
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        reject(
          new Error(
            'ffmpeg not found on PATH; install ffmpeg for read_video / video processing'
          )
        );
        return;
      }
      reject(err);
    });

    proc.on('close', (code: number | null) => {
      signal?.removeEventListener('abort', onAbort);
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          `ffmpeg exited with code ${code}: ${stderr.trim().slice(-500) || '(no stderr)'}`
        )
      );
    });
  });
}
