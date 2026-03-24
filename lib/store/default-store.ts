import { getAppSingleton } from '@/lib/server/app-singleton';
import { JsonAssetStore } from './json/asset-store';
import { JsonProjectStore } from './json/project-store';
import { JsonTraceStore } from './json/trace-store';

/** Same instances as the agent runtime (shared `DATA_DIR`). */
export function createDefaultProjectStore(): JsonProjectStore {
  return getAppSingleton().projectStore;
}

export function createDefaultAssetStore(): JsonAssetStore {
  return getAppSingleton().assetStore;
}

export function createDefaultTraceStore(): JsonTraceStore {
  return getAppSingleton().traceStore;
}
