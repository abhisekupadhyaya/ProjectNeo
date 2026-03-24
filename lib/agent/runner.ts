import { randomUUID } from 'crypto';
import { loadAgentSystemPrompt } from '@/lib/agent/load-system-prompt';
import { dispatchAgentTool, type ToolDispatchContext } from '@/lib/agent/tool-dispatcher';
import { buildChatCompletionRequestFromTrace } from '@/lib/agent/trace-to-messages';
import type {
  AgentRunOptions,
  AgentRuntimeHooks,
  IAgentRunner,
} from '@/lib/agent/interfaces';
import {
  buildIterationPolicyNudge,
  maybeCompressTrace,
} from '@/lib/agent/trace-policy';
import { getLLMAdapterForModel } from '@/lib/llm/adapters';
import { AgentLLMClient } from '@/lib/llm/agent-llm-client';
import { InvalidModelTurnError } from '@/lib/llm/chat-types';
import { GeminiLanguageModelBackend } from '@/lib/llm/gemini/gemini-backend';
import { GeminiClient } from '@/lib/llm/gemini/gemini-client';
import type { IToolFactory } from '@/lib/tools/interfaces';
import type {
  IAssetStore,
  IProjectStore,
  ITraceStore,
  Project,
  TracePhase,
  TraceRunStatus,
  TraceStep,
} from '@/lib/store/interfaces';
import type { AgentToolName } from '@/lib/store/interfaces';
import { TraceConflictError } from '@/lib/store/json/trace-store';
import type { IConfigLoader } from '@/lib/config/interfaces';
import type {
  IFrameExtractExecutor,
  IVideoAppendExecutor,
  IVideoProcessor,
  IVideoTrimExecutor,
} from '@/lib/media/interfaces';

const MAX_TOOL_RETRIES = 3;

const TOOL_PHASE: Partial<Record<AgentToolName, TracePhase>> = {
  generate_image: 'image_loop',
  generate_video: 'video_generation',
  read_image: 'evaluation',
  read_video: 'evaluation',
  trim_video: 'trim',
  append_videos: 'append',
  extract_frame: 'general',
};

function formatUserBrief(project: Project): string {
  const dims = JSON.stringify(project.dimensions ?? {}, null, 2);
  return `Scene brief:\n${project.prompt}\n\nDimensions (JSON):\n${dims}`;
}

export type AgentRunnerDeps = {
  projectStore: IProjectStore;
  traceStore: ITraceStore;
  assetStore: IAssetStore;
  toolFactory: IToolFactory;
  config: IConfigLoader;
  videoProcessor: IVideoProcessor;
  trimExecutor: IVideoTrimExecutor;
  appendExecutor: IVideoAppendExecutor;
  frameExtractExecutor: IFrameExtractExecutor;
  agentLlm: AgentLLMClient;
};

export class AgentRunner implements IAgentRunner {
  constructor(private readonly deps: AgentRunnerDeps) {}

  private emitTrace(
    projectId: string,
    status: TraceRunStatus,
    hooks?: AgentRuntimeHooks
  ): void {
    hooks?.onTraceStatus?.(projectId, status);
  }

  private emitProject(
    projectId: string,
    status: Project['status'],
    hooks?: AgentRuntimeHooks
  ): void {
    hooks?.onProjectStatus?.(projectId, status);
  }

  private emitStep(
    projectId: string,
    step: TraceStep,
    hooks?: AgentRuntimeHooks
  ): void {
    hooks?.onStepAppended?.(projectId, step);
  }

  async run(projectId: string, options?: AgentRunOptions): Promise<void> {
    const hooks = options?.hooks;

    const systemInstruction =
      options?.systemInstruction?.trim() ||
      (await loadAgentSystemPrompt(options?.systemPromptPath));

    const project = await this.deps.projectStore.getById(projectId);
    if (!project) {
      throw new Error(`Project not found: ${projectId}`);
    }

    let trace = await this.deps.traceStore.getByProjectId(projectId);
    if (!trace) {
      try {
        await this.deps.traceStore.create(projectId, {
          initialStatus: 'running',
        });
      } catch (e) {
        if (!(e instanceof TraceConflictError)) {
          throw e;
        }
      }
      trace = await this.deps.traceStore.getByProjectId(projectId);
    }
    if (!trace) {
      throw new Error(`Trace missing for project: ${projectId}`);
    }

    await this.deps.projectStore.update(projectId, { status: 'running' });
    await this.deps.traceStore.updateStatus(projectId, 'running');
    this.emitProject(projectId, 'running', hooks);
    this.emitTrace(projectId, 'running', hooks);

    const adapterModelId = options?.llmAdapterModelId ?? 'gemini-3-flash';
    const adapter = getLLMAdapterForModel(adapterModelId);
    const dataDir = this.deps.config.getDataDir();

    const dispatchCtx: ToolDispatchContext = {
      project,
      factory: this.deps.toolFactory,
      assetStore: this.deps.assetStore,
      config: this.deps.config,
      videoProcessor: this.deps.videoProcessor,
      trimExecutor: this.deps.trimExecutor,
      appendExecutor: this.deps.appendExecutor,
      frameExtractExecutor: this.deps.frameExtractExecutor,
      signal: options?.signal,
    };

    while (true) {
      if (options?.signal?.aborted) {
        const pAbort = await this.deps.projectStore.getById(projectId);
        if (!pAbort) return;
        if (pAbort.stopRequested) {
          await this.deps.traceStore.updateStatus(projectId, 'stopped');
          await this.deps.projectStore.update(projectId, { status: 'stopped' });
          await this.deps.projectStore.clearControlFlags(projectId);
          this.emitTrace(projectId, 'stopped', hooks);
          this.emitProject(projectId, 'stopped', hooks);
          return;
        }
        if (pAbort.pauseRequested) {
          await this.deps.traceStore.updateStatus(projectId, 'paused');
          await this.deps.projectStore.update(projectId, { status: 'paused' });
          this.emitTrace(projectId, 'paused', hooks);
          this.emitProject(projectId, 'paused', hooks);
          return;
        }
      }

      const projFresh = await this.deps.projectStore.getById(projectId);
      if (!projFresh) {
        return;
      }
      if (projFresh.stopRequested) {
        await this.deps.traceStore.updateStatus(projectId, 'stopped');
        await this.deps.projectStore.update(projectId, {
          status: 'stopped',
        });
        await this.deps.projectStore.clearControlFlags(projectId);
        this.emitTrace(projectId, 'stopped', hooks);
        this.emitProject(projectId, 'stopped', hooks);
        return;
      }
      if (projFresh.pauseRequested) {
        await this.deps.traceStore.updateStatus(projectId, 'paused');
        await this.deps.projectStore.update(projectId, { status: 'paused' });
        this.emitTrace(projectId, 'paused', hooks);
        this.emitProject(projectId, 'paused', hooks);
        return;
      }

      const traceNow = await this.deps.traceStore.getByProjectId(projectId);
      if (!traceNow) {
        throw new Error(`Trace missing for project: ${projectId}`);
      }

      const projectNow = await this.deps.projectStore.getById(projectId);
      if (!projectNow) {
        return;
      }

      await maybeCompressTrace(this.deps.traceStore, traceNow);
      const traceForChat =
        (await this.deps.traceStore.getByProjectId(projectId)) ?? traceNow;
      const sortedSteps = [...traceForChat.steps].sort(
        (a, b) => a.sequence - b.sequence
      );
      const runtimePolicyNudge = buildIterationPolicyNudge(sortedSteps);

      const req = await buildChatCompletionRequestFromTrace({
        systemInstruction,
        userBrief: formatUserBrief(projectNow),
        trace: traceForChat,
        dataDir,
        adapter,
        policy: options?.contextPolicy,
        runtimePolicyNudge,
      });

      let turn;
      try {
        const result = await this.deps.agentLlm.completeTurn(req, {
          signal: options?.signal,
          modelOverride: options?.geminiModelId,
        });
        turn = result.turn;
      } catch (e) {
        if (e instanceof InvalidModelTurnError) {
          await this.failRun(
            projectId,
            e.message || 'Invalid model turn (multiple tool calls)',
            hooks
          );
          return;
        }
        throw e;
      }

      const { thoughtText, toolCall } = turn;
      const thought = thoughtText.trim() || '(no thought text)';

      if (!toolCall) {
        const finalStep = await this.deps.traceStore.appendStep(projectId, {
          id: randomUUID(),
          thought,
          status: 'completed',
          phase: 'general',
        });
        this.emitStep(projectId, finalStep, hooks);
        await this.deps.traceStore.updateStatus(projectId, 'completed');
        await this.deps.projectStore.update(projectId, { status: 'completed' });
        this.emitTrace(projectId, 'completed', hooks);
        this.emitProject(projectId, 'completed', hooks);
        return;
      }

      const callId = toolCall.id;
      const phase = TOOL_PHASE[toolCall.name as AgentToolName];

      let traceOutputs: Record<string, unknown> | undefined;
      let lastError: string | undefined;

      for (let attempt = 0; attempt < MAX_TOOL_RETRIES; attempt++) {
        try {
          const out = await dispatchAgentTool(
            toolCall.name,
            toolCall.args,
            dispatchCtx
          );
          traceOutputs = out.traceOutputs;
          break;
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err);
        }
      }

      if (!traceOutputs) {
        const failedStep = await this.deps.traceStore.appendStep(projectId, {
          id: randomUUID(),
          thought,
          status: 'failed',
          phase,
          tool: {
            name: toolCall.name,
            inputs: toolCall.args,
            functionCallId: callId,
            outputs: lastError ? { error: lastError } : undefined,
          },
        });
        this.emitStep(projectId, failedStep, hooks);
        await this.failRun(
          projectId,
          lastError ?? `Tool ${toolCall.name} failed after ${MAX_TOOL_RETRIES} attempts`,
          hooks
        );
        return;
      }

      const toolStep = await this.deps.traceStore.appendStep(projectId, {
        id: randomUUID(),
        thought,
        status: 'completed',
        phase,
        tool: {
          name: toolCall.name,
          inputs: toolCall.args,
          outputs: traceOutputs,
          functionCallId: callId,
        },
      });
      this.emitStep(projectId, toolStep, hooks);

      if (toolCall.name === 'append_videos') {
        const aid = traceOutputs.assetId;
        if (typeof aid === 'string') {
          await this.deps.projectStore.update(projectId, {
            finalVideoAssetId: aid,
          });
        }
      }
    }
  }

  private async failRun(
    projectId: string,
    reason: string,
    hooks?: AgentRuntimeHooks
  ): Promise<void> {
    await this.deps.traceStore.updateStatus(projectId, 'failed');
    await this.deps.projectStore.update(projectId, {
      status: 'failed',
      failureReason: reason,
    });
    this.emitTrace(projectId, 'failed', hooks);
    this.emitProject(projectId, 'failed', hooks);
  }
}

/**
 * Default wiring: Gemini backend + {@link AgentLLMClient}.
 */
export function createDefaultAgentRunner(
  deps: Omit<AgentRunnerDeps, 'agentLlm'> & { gemini?: GeminiClient }
): AgentRunner {
  const gemini = deps.gemini ?? new GeminiClient(deps.config);
  const backend = new GeminiLanguageModelBackend(gemini);
  const agentLlm = new AgentLLMClient(backend);
  return new AgentRunner({ ...deps, agentLlm });
}
