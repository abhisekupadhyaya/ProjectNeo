import fs from 'fs/promises';
import path from 'path';
import type { IConfigLoader } from '@/lib/config/interfaces';

const RUBRIC_REL = path.join('rubric', 'quality-rubric.md');

/**
 * Loads optional human-authored rubric markdown from `{configDir}/rubric/quality-rubric.md`.
 */
export async function loadQualityRubricText(
  config: IConfigLoader
): Promise<string | undefined> {
  const fp = path.join(config.getConfigDir(), RUBRIC_REL);
  try {
    const text = await fs.readFile(fp, 'utf8');
    const t = text.trim();
    return t ? t : undefined;
  } catch (e) {
    if (
      e &&
      typeof e === 'object' &&
      'code' in e &&
      (e as NodeJS.ErrnoException).code === 'ENOENT'
    ) {
      return undefined;
    }
    throw e;
  }
}
