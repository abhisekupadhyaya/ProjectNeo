import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentRunner } from '@/lib/agent/runner';
import { AgentLLMClient } from '@/lib/llm/agent-llm-client';
import type { ILanguageModelBackend } from '@/lib/llm/backend';
import type { ChatCompletionResult } from '@/lib/llm/chat-types';
import type { IVideoProcessor } from '@/lib/media/interfaces';
import {
  FrameExtractExecutor,
  VideoAppendExecutor,
  VideoTrimExecutor,
} from '@/lib/media';
import type { IToolFactory } from '@/lib/tools/interfaces';
import { JsonAssetStore } from '@/lib/store/json/asset-store';
import { JsonProjectStore } from '@/lib/store/json/project-store';
import { JsonTraceStore } from '@/lib/store/json/trace-store';

class TmpCfg {
  constructor(readonly dir: string) {}
  getDataDir(): string {
    return this.dir;
  }
  getReplicateApiToken(): string | undefined {
    return undefined;
  }
  getGeminiApiKey(): string | undefined {
    return undefined;
  }
  getConfigDir(): string {
    return path.join(this.dir, 'config');
  }
}

describe('AgentRunner', () => {
  let dataDir: string;
  let config: TmpCfg;
  let projectStore: JsonProjectStore;
  let traceStore: JsonTraceStore;
  let assetStore: JsonAssetStore;
  let videoProcessor: IVideoProcessor;

  beforeEach(async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-runner-'));
    config = new TmpCfg(dataDir);
    projectStore = new JsonProjectStore(config);
    traceStore = new JsonTraceStore(config);
    assetStore = new JsonAssetStore(config);
    videoProcessor = {
      trim: vi.fn(),
      append: vi.fn(),
      extractFrame: vi.fn(),
      downscale: vi.fn(),
    };
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('runs tool turn then completion turn with mocked backend', async () => {
    const project = await projectStore.create({
      name: 'Test proj',
      prompt: 'A cat',
      imageModelId: 'nanobanana-2',
      videoModelId: 'wan-2.2-i2v-fast',
      dimensions: {},
      status: 'queued',
    });

    const toolFactory: IToolFactory = {
      getImageGenerator: vi.fn(() => ({
        modelId: 'nanobanana-2',
        generate: vi.fn().mockResolvedValue({ assetId: 'gen-img-1' }),
      })),
      getVideoGenerator: vi.fn(() => ({
        modelId: 'wan',
        generate: vi.fn().mockRejectedValue(new Error('not used')),
      })),
    };

    let call = 0;
    const backend: ILanguageModelBackend = {
      complete: vi.fn(async (): Promise<ChatCompletionResult> => {
        call += 1;
        if (call === 1) {
          return {
            turn: {
              thoughtText: 'I will generate an image',
              toolCall: {
                id: 'fc_generate_image_0',
                name: 'generate_image',
                args: { prompt: 'cat' },
              },
            },
            functionCallCount: 1,
          };
        }
        return {
          turn: { thoughtText: 'All done' },
        };
      }),
    };

    const agentLlm = new AgentLLMClient(backend);
    const trimExecutor = new VideoTrimExecutor(assetStore, videoProcessor);
    const appendExecutor = new VideoAppendExecutor(assetStore, videoProcessor);
    const frameExecutor = new FrameExtractExecutor(assetStore, videoProcessor);

    const runner = new AgentRunner({
      projectStore,
      traceStore,
      assetStore,
      toolFactory,
      config,
      videoProcessor,
      trimExecutor,
      appendExecutor,
      frameExtractExecutor: frameExecutor,
      agentLlm,
    });

    await runner.run(project.id, {
      systemInstruction: 'You are a test agent',
    });

    const p = await projectStore.getById(project.id);
    expect(p?.status).toBe('completed');

    const trace = await traceStore.getByProjectId(project.id);
    expect(trace?.status).toBe('completed');
    expect(trace?.steps.length).toBe(2);
    expect(trace?.steps[0]?.tool?.name).toBe('generate_image');
    expect(trace?.steps[0]?.tool?.outputs?.assetId).toBe('gen-img-1');
    expect(trace?.steps[1]?.thought).toContain('All done');
  });
});
