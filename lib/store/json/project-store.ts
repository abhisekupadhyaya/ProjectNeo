import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { writeFileAtomic } from '../atomic-write';
import type {
  IProjectStore,
  Project,
  ProjectCreate,
  ProjectStatus,
} from '../interfaces';

/**
 * Thrown when `update`, flags, or similar require an existing project file.
 */
export class ProjectNotFoundError extends Error {
  constructor(readonly projectId: string) {
    super(`Project not found: ${projectId}`);
    this.name = 'ProjectNotFoundError';
  }
}

function validateProjectCreate(input: ProjectCreate): void {
  if (!input.prompt?.trim()) {
    throw new Error('ProjectCreate.prompt is required and must be non-empty');
  }
  if (!input.imageModelId?.trim()) {
    throw new Error('ProjectCreate.imageModelId is required');
  }
  if (!input.videoModelId?.trim()) {
    throw new Error('ProjectCreate.videoModelId is required');
  }
}

function isProjectRecord(value: unknown): value is Project {
  if (value === null || typeof value !== 'object') return false;
  const o = value as Record<string, unknown>;
  return (
    typeof o.id === 'string' &&
    typeof o.name === 'string' &&
    typeof o.status === 'string' &&
    typeof o.prompt === 'string' &&
    typeof o.imageModelId === 'string' &&
    typeof o.videoModelId === 'string' &&
    typeof o.dimensions === 'object' &&
    o.dimensions !== null &&
    !Array.isArray(o.dimensions) &&
    typeof o.createdAt === 'string' &&
    typeof o.updatedAt === 'string' &&
    typeof o.pauseRequested === 'boolean' &&
    typeof o.stopRequested === 'boolean'
  );
}

/**
 * JSON file-backed project store. One file per project under `{dataDir}/projects/{id}.json`.
 *
 * Concurrency: assumes a single writer per project id per process.
 */
export class JsonProjectStore implements IProjectStore {
  constructor(private readonly config: IConfigLoader) {}

  private projectsDir(): string {
    return path.join(this.config.getDataDir(), 'projects');
  }

  private filePath(id: string): string {
    return path.join(this.projectsDir(), `${id}.json`);
  }

  async create(project: ProjectCreate): Promise<Project> {
    validateProjectCreate(project);
    const now = new Date().toISOString();
    const id = randomUUID();
    const status: ProjectStatus = project.status ?? 'draft';
    const full: Project = {
      id,
      name: project.name,
      status,
      prompt: project.prompt,
      imageModelId: project.imageModelId,
      videoModelId: project.videoModelId,
      dimensions: { ...project.dimensions },
      createdAt: now,
      updatedAt: now,
      pauseRequested: false,
      stopRequested: false,
    };
    const fp = this.filePath(id);
    await writeFileAtomic(fp, JSON.stringify(full, null, 2));
    return full;
  }

  async getById(id: string): Promise<Project | null> {
    const fp = this.filePath(id);
    try {
      const raw = await fs.readFile(fp, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      if (!isProjectRecord(parsed)) {
        throw new Error(`Corrupt project JSON: ${fp}`);
      }
      return parsed;
    } catch (e) {
      if (e && typeof e === 'object' && 'code' in e && (e as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw e;
    }
  }

  async list(options?: {
    sort?: 'newest' | 'oldest';
    limit?: number;
  }): Promise<Project[]> {
    const dir = this.projectsDir();
    let names: string[];
    try {
      names = await fs.readdir(dir);
    } catch (e) {
      if (e && typeof e === 'object' && 'code' in e && (e as NodeJS.ErrnoException).code === 'ENOENT') {
        return [];
      }
      throw e;
    }
    const jsonFiles = names.filter((n) => n.endsWith('.json'));
    const projects: Project[] = [];
    for (const name of jsonFiles) {
      const id = name.replace(/\.json$/i, '');
      const p = await this.getById(id);
      if (p) projects.push(p);
    }
    const sort = options?.sort ?? 'newest';
    projects.sort((a, b) => {
      const ta = new Date(a.createdAt).getTime();
      const tb = new Date(b.createdAt).getTime();
      return sort === 'newest' ? tb - ta : ta - tb;
    });
    const limit = options?.limit;
    if (limit !== undefined && limit >= 0) {
      return projects.slice(0, limit);
    }
    return projects;
  }

  async update(id: string, patch: Partial<Project>): Promise<Project> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new ProjectNotFoundError(id);
    }
    const { dimensions: patchDimensions, ...mutablePatch } = patch;

    const next: Project = { ...existing, updatedAt: new Date().toISOString() };
    const writable = next as unknown as Record<string, unknown>;
    for (const [key, value] of Object.entries(mutablePatch)) {
      if (key === 'id' || key === 'createdAt') {
        continue;
      }
      if (value === undefined) {
        continue;
      }
      if (value === null) {
        if (
          key === 'failureReason' ||
          key === 'interruptedByRestart' ||
          key === 'finalVideoAssetId'
        ) {
          delete writable[key];
        }
        continue;
      }
      writable[key] = value;
    }
    next.id = existing.id;
    next.createdAt = existing.createdAt;
    if (patchDimensions !== undefined) {
      next.dimensions = { ...existing.dimensions, ...patchDimensions };
    }
    await writeFileAtomic(this.filePath(id), JSON.stringify(next, null, 2));
    return next;
  }

  async setControlFlags(
    id: string,
    flags: { pauseRequested?: boolean; stopRequested?: boolean }
  ): Promise<void> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new ProjectNotFoundError(id);
    }
    const next: Project = {
      ...existing,
      pauseRequested:
        flags.pauseRequested !== undefined
          ? flags.pauseRequested
          : existing.pauseRequested,
      stopRequested:
        flags.stopRequested !== undefined
          ? flags.stopRequested
          : existing.stopRequested,
      updatedAt: new Date().toISOString(),
    };
    await writeFileAtomic(this.filePath(id), JSON.stringify(next, null, 2));
  }

  async clearControlFlags(id: string): Promise<void> {
    const existing = await this.getById(id);
    if (!existing) {
      throw new ProjectNotFoundError(id);
    }
    const next: Project = {
      ...existing,
      pauseRequested: false,
      stopRequested: false,
      updatedAt: new Date().toISOString(),
    };
    await writeFileAtomic(this.filePath(id), JSON.stringify(next, null, 2));
  }

  async delete(id: string): Promise<void> {
    const fp = this.filePath(id);
    try {
      await fs.unlink(fp);
    } catch (e) {
      if (e && typeof e === 'object' && 'code' in e && (e as NodeJS.ErrnoException).code === 'ENOENT') {
        return;
      }
      throw e;
    }
  }
}
