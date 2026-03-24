import type { IConfigLoader } from '@/lib/config/interfaces';
import { serializeMediaRefForTrace } from '@/lib/llm/media-ref';
import type { MediaRef } from '@/lib/llm/media-ref';
import type {
  IFrameExtractExecutor,
  IVideoAppendExecutor,
  IVideoProcessor,
  IVideoTrimExecutor,
} from '@/lib/media/interfaces';
import type { IAssetStore, Project } from '@/lib/store/interfaces';
import { AGENT_TOOL_NAMES, type AgentToolName } from '@/lib/store/interfaces';
import type { IToolFactory } from '@/lib/tools/interfaces';
import {
  executeAppendVideos,
  executeExtractFrame,
  executeGenerateImage,
  executeGenerateVideo,
  executeReadImage,
  executeReadVideo,
  executeTrimVideo,
} from './tools';

const TOOL_SET = new Set<string>(AGENT_TOOL_NAMES);

export type ToolDispatchContext = {
  project: Project;
  factory: IToolFactory;
  assetStore: IAssetStore;
  config: IConfigLoader;
  videoProcessor: IVideoProcessor;
  trimExecutor: IVideoTrimExecutor;
  appendExecutor: IVideoAppendExecutor;
  frameExtractExecutor: IFrameExtractExecutor;
  signal?: AbortSignal;
  shotId?: string;
  /** Passed to {@link executeExtractFrame} as provenance (not in LLM schema). */
  extractPurpose?: string;
};

export class UnknownAgentToolError extends Error {
  constructor(name: string) {
    super(`Unknown agent tool: ${name}`);
    this.name = 'UnknownAgentToolError';
  }
}

function asString(v: unknown, field: string): string {
  if (typeof v !== 'string' || !v.trim()) {
    throw new Error(`${field} must be a non-empty string`);
  }
  return v;
}

function asNumber(v: unknown, field: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new Error(`${field} must be a finite number`);
  }
  return v;
}

export async function dispatchAgentTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolDispatchContext
): Promise<{ traceOutputs: Record<string, unknown>; mediaRef?: MediaRef }> {
  if (!TOOL_SET.has(name)) {
    throw new UnknownAgentToolError(name);
  }

  const {
    project,
    factory,
    assetStore,
    config,
    videoProcessor,
    trimExecutor,
    appendExecutor,
    frameExtractExecutor,
    signal,
    shotId,
  } = ctx;
  const dataDir = config.getDataDir();

  switch (name as AgentToolName) {
    case 'generate_image': {
      const r = await executeGenerateImage(
        factory,
        project,
        {
          prompt: asString(args.prompt, 'prompt'),
          referenceImageAssetId:
            typeof args.referenceImageAssetId === 'string'
              ? args.referenceImageAssetId
              : undefined,
          aspectRatio:
            typeof args.aspectRatio === 'string' ? args.aspectRatio : undefined,
        },
        { signal }
      );
      const asset = await assetStore.getById(r.assetId);
      return {
        traceOutputs: {
          assetId: r.assetId,
          assetType: r.assetType,
          ...(asset?.thumbnailUrl ? { thumbnailUrl: asset.thumbnailUrl } : {}),
        },
      };
    }
    case 'generate_video': {
      const r = await executeGenerateVideo(
        factory,
        project,
        {
          prompt: asString(args.prompt, 'prompt'),
          startImageAssetId: asString(
            args.startImageAssetId,
            'startImageAssetId'
          ),
          endImageAssetId:
            typeof args.endImageAssetId === 'string'
              ? args.endImageAssetId
              : undefined,
          durationSeconds:
            typeof args.durationSeconds === 'number'
              ? args.durationSeconds
              : undefined,
        },
        { signal }
      );
      const asset = await assetStore.getById(r.assetId);
      const traceOutputs: Record<string, unknown> = {
        assetId: r.assetId,
        assetType: r.assetType,
      };
      if (r.durationSeconds !== undefined) {
        traceOutputs.durationSeconds = r.durationSeconds;
      }
      if (asset?.thumbnailUrl) {
        traceOutputs.thumbnailUrl = asset.thumbnailUrl;
      }
      return { traceOutputs };
    }
    case 'read_image': {
      const ref = await executeReadImage(
        {
          assetStore,
          projectId: project.id,
        },
        { assetId: asString(args.assetId, 'assetId') }
      );
      return {
        traceOutputs: serializeMediaRefForTrace(ref, { dataDir }),
        mediaRef: ref,
      };
    }
    case 'read_video': {
      const ref = await executeReadVideo(
        {
          assetStore,
          videoProcessor,
          config,
          projectId: project.id,
          signal,
        },
        {
          assetId: asString(args.assetId, 'assetId'),
        }
      );
      return {
        traceOutputs: {
          ...serializeMediaRefForTrace(ref, { dataDir }),
          sourceAssetId: ref.assetId,
          note: 'path is downscaled derivative; not the original asset file',
        },
        mediaRef: ref,
      };
    }
    case 'trim_video': {
      const sourceId = asString(args.assetId, 'assetId');
      const ref = await executeTrimVideo(
        {
          assetStore,
          trimExecutor,
          projectId: project.id,
          shotId,
          signal,
        },
        {
          assetId: sourceId,
          startSeconds: asNumber(args.startSeconds, 'startSeconds'),
          endSeconds: asNumber(args.endSeconds, 'endSeconds'),
        }
      );
      return {
        traceOutputs: {
          ...serializeMediaRefForTrace(ref, { dataDir }),
          sourceVideoId: sourceId,
        },
        mediaRef: ref,
      };
    }
    case 'append_videos': {
      if (!Array.isArray(args.assetIds)) {
        throw new Error('append_videos requires assetIds array');
      }
      const assetIds = args.assetIds.map((x, i) =>
        asString(x, `assetIds[${i}]`)
      );
      const ref = await executeAppendVideos(
        {
          assetStore,
          appendExecutor,
          projectId: project.id,
          shotIds: shotId ? [shotId] : undefined,
          signal,
        },
        { assetIds }
      );
      return {
        traceOutputs: {
          ...serializeMediaRefForTrace(ref, { dataDir }),
          sourceVideoIds: assetIds,
        },
        mediaRef: ref,
      };
    }
    case 'extract_frame': {
      const sourceVid = asString(args.assetId, 'assetId');
      const ref = await executeExtractFrame(
        {
          assetStore,
          frameExtractExecutor,
          projectId: project.id,
          shotId,
          purpose: ctx.extractPurpose,
          signal,
        },
        {
          assetId: sourceVid,
          timestampSeconds: asNumber(args.timestampSeconds, 'timestampSeconds'),
        }
      );
      return {
        traceOutputs: {
          ...serializeMediaRefForTrace(ref, { dataDir }),
          sourceVideoId: sourceVid,
        },
        mediaRef: ref,
      };
    }
    default:
      throw new UnknownAgentToolError(name);
  }
}
