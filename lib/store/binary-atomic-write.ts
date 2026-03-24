import fs from 'fs/promises';
import path from 'path';

/**
 * Writes binary data to `filePath` atomically (same-directory temp + rename).
 * Creates parent directories if missing.
 */
export async function writeBinaryAtomic(
  filePath: string,
  buffer: Buffer
): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(tmp, buffer);
    await fs.rename(tmp, filePath);
  } catch (err) {
    await fs.unlink(tmp).catch(() => {
      /* ignore */
    });
    throw err;
  }
}
