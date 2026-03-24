import fs from 'fs/promises';
import path from 'path';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { writeFileAtomic } from '@/lib/store/atomic-write';

const QUEUE_VERSION = 1 as const;

type QueueFile = {
  version: typeof QUEUE_VERSION;
  orderIds: string[];
};

function isQueueFile(v: unknown): v is QueueFile {
  if (v === null || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    o.version === QUEUE_VERSION &&
    Array.isArray(o.orderIds) &&
    o.orderIds.every((x) => typeof x === 'string')
  );
}

/**
 * Persisted FIFO of project IDs waiting for the single active runner slot.
 */
export class JsonExecutionQueue {
  constructor(private readonly config: IConfigLoader) {}

  private filePath(): string {
    return path.join(this.config.getDataDir(), 'execution-queue.json');
  }

  private async read(): Promise<string[]> {
    const fp = this.filePath();
    try {
      const raw = await fs.readFile(fp, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!isQueueFile(parsed)) {
        return [];
      }
      return [...parsed.orderIds];
    } catch (e) {
      if (
        e &&
        typeof e === 'object' &&
        'code' in e &&
        (e as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        return [];
      }
      throw e;
    }
  }

  private async write(orderIds: string[]): Promise<void> {
    const dataDir = this.config.getDataDir();
    await fs.mkdir(dataDir, { recursive: true });
    const body: QueueFile = { version: QUEUE_VERSION, orderIds };
    await writeFileAtomic(this.filePath(), JSON.stringify(body, null, 2));
  }

  async list(): Promise<string[]> {
    return this.read();
  }

  async peek(): Promise<string | null> {
    const q = await this.read();
    return q[0] ?? null;
  }

  async enqueue(projectId: string): Promise<void> {
    const q = await this.read();
    if (q.includes(projectId)) return;
    q.push(projectId);
    await this.write(q);
  }

  async remove(projectId: string): Promise<void> {
    const q = await this.read().then((ids) => ids.filter((id) => id !== projectId));
    await this.write(q);
  }

  /** Removes and returns the next id, if any. */
  async dequeue(): Promise<string | null> {
    const q = await this.read();
    if (q.length === 0) return null;
    const [next, ...rest] = q;
    await this.write(rest);
    return next ?? null;
  }
}
