import path from 'path';
import type { IConfigLoader } from './interfaces';

/**
 * Uses `process.env.DATA_DIR` when set (trimmed); otherwise `./data` under cwd.
 */
export class EnvConfigLoader implements IConfigLoader {
  getDataDir(): string {
    const fromEnv = process.env.DATA_DIR?.trim();
    if (fromEnv) {
      return path.resolve(fromEnv);
    }
    return path.join(process.cwd(), 'data');
  }

  getConfigDir(): string {
    const fromEnv = process.env.CONFIG_DIR?.trim();
    if (fromEnv) {
      return path.resolve(fromEnv);
    }
    return path.join(process.cwd(), 'config');
  }

  getReplicateApiToken(): string | undefined {
    const t = process.env.REPLICATE_API_TOKEN?.trim();
    return t || undefined;
  }

  getGeminiApiKey(): string | undefined {
    const k = process.env.GEMINI_API_KEY?.trim();
    return k || undefined;
  }
}
