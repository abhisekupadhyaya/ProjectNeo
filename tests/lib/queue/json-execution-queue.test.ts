import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { JsonExecutionQueue } from '@/lib/queue/json-execution-queue';

class Cfg implements IConfigLoader {
  constructor(readonly dir: string) {}
  getDataDir() {
    return this.dir;
  }
  getConfigDir() {
    return path.join(this.dir, 'config');
  }
  getReplicateApiToken() {
    return undefined;
  }
  getGeminiApiKey() {
    return undefined;
  }
}

describe('JsonExecutionQueue', () => {
  let dir: string;
  let q: JsonExecutionQueue;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 've-q-'));
    q = new JsonExecutionQueue(new Cfg(dir));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('enqueues, peeks, dequeues FIFO, and dedupes', async () => {
    expect(await q.peek()).toBeNull();
    await q.enqueue('a');
    await q.enqueue('b');
    await q.enqueue('a');
    expect(await q.list()).toEqual(['a', 'b']);
    expect(await q.peek()).toBe('a');
    expect(await q.dequeue()).toBe('a');
    expect(await q.dequeue()).toBe('b');
    expect(await q.dequeue()).toBeNull();
  });

  it('remove drops id', async () => {
    await q.enqueue('x');
    await q.enqueue('y');
    await q.remove('x');
    expect(await q.list()).toEqual(['y']);
  });
});
