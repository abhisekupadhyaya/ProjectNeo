import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { writeBinaryAtomic } from '../binary-atomic-write';
import { writeFileAtomic } from '../atomic-write';
import type {
  Asset,
  AssetCreate,
  AssetSource,
  IAssetStore,
} from '../interfaces';

const INDEX_VERSION = 1 as const;

const ASSET_SOURCES: ReadonlySet<AssetSource> = new Set([
  'generated',
  'extracted',
  'trimmed',
  'appended',
  'final',
]);

/** Normalize MIME (strip parameters) → file extension; unknown → `bin`. */
export function mimeTypeToExtension(mimeType: string): string {
  const base = mimeType.split(';')[0].trim().toLowerCase();
  const map: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  };
  return map[base] ?? 'bin';
}

interface AssetIndexFile {
  version: number;
  assets: Record<string, Asset>;
}

export class AssetNotFoundError extends Error {
  constructor(readonly assetId: string) {
    super(`Asset not found: ${assetId}`);
    this.name = 'AssetNotFoundError';
  }
}

export class AssetMediaMissingError extends Error {
  constructor(readonly assetId: string, message = 'Media file not on disk') {
    super(`Asset ${assetId}: ${message}`);
    this.name = 'AssetMediaMissingError';
  }
}

function validateAssetCreate(input: AssetCreate): void {
  if (!input.projectId?.trim()) {
    throw new Error('AssetCreate.projectId is required');
  }
  if (input.type !== 'image' && input.type !== 'video') {
    throw new Error('AssetCreate.type must be image or video');
  }
  if (!ASSET_SOURCES.has(input.source)) {
    throw new Error('AssetCreate.source is invalid');
  }
}

function isAssetRecord(value: unknown): value is Asset {
  if (value === null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.projectId !== 'string') return false;
  if (o.type !== 'image' && o.type !== 'video') return false;
  if (typeof o.source !== 'string' || !ASSET_SOURCES.has(o.source as AssetSource)) {
    return false;
  }
  if (typeof o.createdAt !== 'string' || typeof o.updatedAt !== 'string') return false;
  if (o.metadata !== undefined) {
    if (typeof o.metadata !== 'object' || o.metadata === null || Array.isArray(o.metadata)) {
      return false;
    }
  }
  if (o.mimeType !== undefined && typeof o.mimeType !== 'string') return false;
  if (o.shotId !== undefined && typeof o.shotId !== 'string') return false;
  if (o.thumbnailUrl !== undefined && typeof o.thumbnailUrl !== 'string') return false;
  if (o.sizeBytes !== undefined && typeof o.sizeBytes !== 'number') return false;
  return true;
}

function normalizeAssetFromJson(rec: unknown, id: string): Asset {
  if (!isAssetRecord(rec) || (rec as Asset).id !== id) {
    throw new Error('Invalid asset record');
  }
  const a = rec as Asset;
  return { ...a, metadata: a.metadata ?? {} };
}

function isAssetIndexFile(value: unknown): value is AssetIndexFile {
  if (value === null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  if (o.version !== INDEX_VERSION) return false;
  if (typeof o.assets !== 'object' || o.assets === null || Array.isArray(o.assets)) {
    return false;
  }
  const assets = o.assets as Record<string, unknown>;
  for (const [id, rec] of Object.entries(assets)) {
    if (!isAssetRecord(rec) || (rec as Asset).id !== id) return false;
  }
  return true;
}

function normalizeIndex(parsed: AssetIndexFile): AssetIndexFile {
  const assets: Record<string, Asset> = {};
  for (const [id, rec] of Object.entries(parsed.assets)) {
    assets[id] = normalizeAssetFromJson(rec, id);
  }
  return { version: parsed.version, assets };
}

/**
 * JSON index + filesystem media under `{dataDir}/media/`.
 * Serializes mutations to `assets/index.json` with an in-process queue.
 */
export class JsonAssetStore implements IAssetStore {
  private indexMutationChain: Promise<void> = Promise.resolve();

  constructor(private readonly config: IConfigLoader) {}

  private withIndexLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.indexMutationChain.then(fn, fn);
    this.indexMutationChain = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private assetsIndexPath(): string {
    return path.join(this.config.getDataDir(), 'assets', 'index.json');
  }

  private mediaDir(): string {
    return path.join(this.config.getDataDir(), 'media');
  }

  private imagesDir(): string {
    return path.join(this.mediaDir(), 'images');
  }

  private videosDir(): string {
    return path.join(this.mediaDir(), 'videos');
  }

  private thumbnailsDir(): string {
    return path.join(this.mediaDir(), 'thumbnails');
  }

  private async readIndex(): Promise<AssetIndexFile> {
    const fp = this.assetsIndexPath();
    try {
      const raw = await fs.readFile(fp, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!isAssetIndexFile(parsed)) {
        throw new Error(`Corrupt asset index JSON: ${fp}`);
      }
      return normalizeIndex(parsed);
    } catch (e) {
      if (
        e &&
        typeof e === 'object' &&
        'code' in e &&
        (e as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        return { version: INDEX_VERSION, assets: {} };
      }
      throw e;
    }
  }

  private async writeIndex(index: AssetIndexFile): Promise<void> {
    await writeFileAtomic(
      this.assetsIndexPath(),
      JSON.stringify(index, null, 2)
    );
  }

  private absoluteMediaFilePath(asset: Asset): string {
    const ext = mimeTypeToExtension(asset.mimeType ?? '');
    const base = asset.type === 'image' ? this.imagesDir() : this.videosDir();
    return path.join(base, `${asset.id}.${ext}`);
  }

  async create(asset: AssetCreate): Promise<Asset> {
    validateAssetCreate(asset);
    return this.withIndexLock(async () => {
      const index = await this.readIndex();
      const now = new Date().toISOString();
      const id = randomUUID();
      const full: Asset = {
        id,
        projectId: asset.projectId.trim(),
        type: asset.type,
        source: asset.source,
        shotId: asset.shotId,
        createdAt: now,
        updatedAt: now,
        metadata: { ...(asset.metadata ?? {}) },
      };
      index.assets[id] = full;
      await this.writeIndex(index);
      return full;
    });
  }

  async getById(id: string): Promise<Asset | null> {
    const index = await this.readIndex();
    return index.assets[id] ?? null;
  }

  async listByProjectId(
    projectId: string,
    type?: 'image' | 'video'
  ): Promise<Asset[]> {
    const index = await this.readIndex();
    const list = Object.values(index.assets).filter(
      (a) => a.projectId === projectId && (type === undefined || a.type === type)
    );
    list.sort((a, b) => {
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return tb - ta;
    });
    return list;
  }

  async update(id: string, patch: Partial<Asset>): Promise<Asset> {
    return this.withIndexLock(async () => {
      const index = await this.readIndex();
      const existing = index.assets[id];
      if (!existing) {
        throw new AssetNotFoundError(id);
      }
      if (patch.id !== undefined && patch.id !== existing.id) {
        throw new Error('Cannot change asset id');
      }
      if (patch.projectId !== undefined && patch.projectId !== existing.projectId) {
        throw new Error('Cannot change asset projectId');
      }

      const next: Asset = {
        ...existing,
        updatedAt: new Date().toISOString(),
      };

      const { metadata: metaPatch, ...rest } = patch;
      const skip = new Set(['id', 'projectId', 'metadata']);
      for (const [key, value] of Object.entries(rest)) {
        if (value === undefined || skip.has(key)) continue;
        (next as unknown as Record<string, unknown>)[key] = value;
      }
      if (metaPatch !== undefined) {
        next.metadata = { ...existing.metadata, ...metaPatch };
      }

      next.id = existing.id;
      next.projectId = existing.projectId;
      index.assets[id] = next;
      await this.writeIndex(index);
      return next;
    });
  }

  async getMediaPath(id: string): Promise<string> {
    const asset = await this.getById(id);
    if (!asset) {
      throw new AssetNotFoundError(id);
    }
    if (!asset.mimeType?.trim()) {
      throw new AssetMediaMissingError(id, 'mimeType not set; call saveMedia first');
    }
    const abs = this.absoluteMediaFilePath(asset);
    try {
      await fs.access(abs);
    } catch {
      throw new AssetMediaMissingError(id);
    }
    return abs;
  }

  async saveMedia(id: string, buffer: Buffer, mimeType: string): Promise<string> {
    if (!mimeType?.trim()) {
      throw new Error('mimeType is required');
    }
    const asset = await this.getById(id);
    if (!asset) {
      throw new AssetNotFoundError(id);
    }
    const ext = mimeTypeToExtension(mimeType);
    const dir = asset.type === 'image' ? this.imagesDir() : this.videosDir();
    const abs = path.join(dir, `${id}.${ext}`);

    await writeBinaryAtomic(abs, buffer);

    await this.withIndexLock(async () => {
      const index = await this.readIndex();
      const current = index.assets[id];
      if (!current) {
        throw new AssetNotFoundError(id);
      }
      const updated: Asset = {
        ...current,
        mimeType: mimeType.split(';')[0].trim(),
        updatedAt: new Date().toISOString(),
        sizeBytes: buffer.length,
      };
      index.assets[id] = updated;
      await this.writeIndex(index);
    });

    return abs;
  }

  async delete(id: string): Promise<void> {
    const snapshot = await this.withIndexLock(async () => {
      const index = await this.readIndex();
      const existing = index.assets[id];
      if (!existing) {
        return null;
      }
      const copy = { ...existing, metadata: { ...existing.metadata } };
      delete index.assets[id];
      await this.writeIndex(index);
      return copy;
    });

    if (!snapshot) {
      return;
    }

    const ignoreEnoent = (e: unknown) => {
      if (
        e &&
        typeof e === 'object' &&
        'code' in e &&
        (e as NodeJS.ErrnoException).code === 'ENOENT'
      ) {
        return;
      }
      throw e;
    };

    if (snapshot.mimeType?.trim()) {
      const abs = path.join(
        snapshot.type === 'image' ? this.imagesDir() : this.videosDir(),
        `${snapshot.id}.${mimeTypeToExtension(snapshot.mimeType)}`
      );
      await fs.unlink(abs).catch(ignoreEnoent);
    } else {
      const exts = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'mp4', 'webm', 'mov', 'bin'];
      for (const sub of [this.imagesDir(), this.videosDir()]) {
        for (const ext of exts) {
          await fs.unlink(path.join(sub, `${id}.${ext}`)).catch(ignoreEnoent);
        }
      }
    }

    await fs
      .unlink(path.join(this.thumbnailsDir(), `${id}.jpg`))
      .catch(ignoreEnoent);
  }
}
