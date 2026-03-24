import fs from 'fs/promises';
import path from 'path';

/**
 * Writes UTF-8 text to `filePath` atomically (same-directory temp + rename).
 * Creates parent directories if missing.
 */
export async function writeFileAtomic(
  filePath: string,
  content: string
): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.writeFile(tmp, content, 'utf8');
    await fs.rename(tmp, filePath);
  } catch (err) {
    await fs.unlink(tmp).catch(() => {
      /* ignore */
    });
    throw err;
  }
}
