import path from 'path';
import type {
  ChatCompletionRequest,
  ChatMessage,
  ChatPart,
  ToolDeclaration,
} from '@/lib/llm/chat-types';
import { syntheticCallId } from '@/lib/llm/gemini/gemini-backend';
import type { ILLMAdapter } from '@/lib/llm/interfaces';
import type { ContentPart } from '@/lib/llm/interfaces';
import type { MediaRef } from '@/lib/llm/media-ref';
import type { Trace, TraceStep } from '@/lib/store/interfaces';
import { AGENT_TOOL_DECLARATIONS } from './agent-tool-declarations';

export type ContextBuildPolicy = {
  /** Reinject inline media for the last N read_image / read_video steps. Default 3. */
  maxMediaSteps?: number;
};

function mediaRefFromReadToolOutputs(
  toolName: string,
  outputs: Record<string, unknown>,
  dataDir: string
): MediaRef | undefined {
  if (toolName !== 'read_image' && toolName !== 'read_video') {
    return undefined;
  }
  const assetId = outputs.assetId;
  const assetType = outputs.assetType;
  const mimeType =
    typeof outputs.mimeType === 'string'
      ? outputs.mimeType
      : 'application/octet-stream';
  if (
    typeof assetId !== 'string' ||
    (assetType !== 'image' && assetType !== 'video')
  ) {
    return undefined;
  }
  let filePath: string;
  if (typeof outputs.pathRelativeToDataDir === 'string') {
    filePath = path.join(dataDir, outputs.pathRelativeToDataDir);
  } else {
    return undefined;
  }
  const ref: MediaRef = {
    assetId,
    assetType,
    path: filePath,
    mimeType,
  };
  if (typeof outputs.durationSeconds === 'number') {
    ref.durationSeconds = outputs.durationSeconds;
  }
  if (typeof outputs.width === 'number') {
    ref.width = outputs.width;
  }
  if (typeof outputs.height === 'number') {
    ref.height = outputs.height;
  }
  return ref;
}

function sanitizeToolOutputsForResponse(
  outputs: Record<string, unknown>
): Record<string, unknown> {
  const rest = { ...outputs };
  delete rest.note;
  return rest;
}

function indexReadMediaSteps(steps: TraceStep[]): number[] {
  const out: number[] = [];
  steps.forEach((s, i) => {
    const n = s.tool?.name;
    if (n === 'read_image' || n === 'read_video') {
      out.push(i);
    }
  });
  return out;
}

function stepShouldIncludeReadMedia(
  stepIndex: number,
  steps: TraceStep[],
  maxMedia: number,
  summaryCutoffSequence: number | undefined
): boolean {
  const s = steps[stepIndex]!;
  const name = s.tool?.name;
  if (name !== 'read_image' && name !== 'read_video') {
    return false;
  }
  if (
    summaryCutoffSequence !== undefined &&
    s.sequence <= summaryCutoffSequence
  ) {
    return false;
  }
  const readIdx = indexReadMediaSteps(steps);
  const pos = readIdx.indexOf(stepIndex);
  if (pos === -1) {
    return false;
  }
  return pos >= readIdx.length - maxMedia;
}

function contentPartsToChatParts(
  parts: ContentPart[],
  functionCallId: string
): ChatPart[] {
  const out: ChatPart[] = [];
  for (const p of parts) {
    if ('functionResponse' in p && p.functionResponse) {
      const fr = p.functionResponse as {
        name: string;
        response: Record<string, unknown>;
      };
      out.push({
        type: 'functionResponse',
        id: functionCallId,
        name: fr.name,
        response: fr.response,
      });
    }
    if ('inlineData' in p && p.inlineData) {
      const id = p.inlineData as { mimeType: string; data: string };
      out.push({
        type: 'inlineData',
        mimeType: id.mimeType,
        data: id.data,
      });
    }
  }
  return out;
}

function resolveStepFunctionCallId(
  step: TraceStep,
  usedCallIds: Set<string>
): string | undefined {
  const tool = step.tool;
  if (!tool?.name) return undefined;

  const toolName = tool.name;
  const persistedId = tool.functionCallId;
  const hasPersistedId =
    typeof persistedId === 'string' && persistedId.trim().length > 0;
  const preferredId = hasPersistedId
    ? persistedId
    : syntheticCallId(toolName, step.sequence);

  if (!usedCallIds.has(preferredId)) {
    usedCallIds.add(preferredId);
    return preferredId;
  }

  const dedupedId = syntheticCallId(toolName, step.sequence);
  usedCallIds.add(dedupedId);
  return dedupedId;
}

/**
 * Rebuild {@link ChatCompletionRequest} from persisted trace + fixed prompts for the next LLM call.
 */
export async function buildChatCompletionRequestFromTrace(params: {
  systemInstruction: string;
  userBrief: string;
  trace: Trace;
  dataDir: string;
  adapter: ILLMAdapter;
  tools?: ToolDeclaration[];
  policy?: ContextBuildPolicy;
  /** Appended as an extra user turn (iteration guardrails, etc.). */
  runtimePolicyNudge?: string;
}): Promise<ChatCompletionRequest> {
  const {
    systemInstruction,
    userBrief,
    trace,
    dataDir,
    adapter,
    tools = AGENT_TOOL_DECLARATIONS,
    policy,
    runtimePolicyNudge,
  } = params;

  const maxMedia = policy?.maxMediaSteps ?? 3;
  const summaryCutoff = trace.contextSummary?.summarizedUpToSequence;

  const messages: ChatMessage[] = [];

  messages.push({
    role: 'user',
    parts: [{ type: 'text', text: userBrief }],
  });

  if (runtimePolicyNudge?.trim()) {
    messages.push({
      role: 'user',
      parts: [{ type: 'text', text: runtimePolicyNudge.trim() }],
    });
  }

  if (trace.contextSummary?.text?.trim()) {
    messages.push({
      role: 'user',
      parts: [
        {
          type: 'text',
          text: `Compressed prior context (for continuity):\n${trace.contextSummary.text.trim()}`,
        },
      ],
    });
  }

  const sorted = [...trace.steps].sort((a, b) => a.sequence - b.sequence);
  const steps =
    summaryCutoff === undefined
      ? sorted
      : sorted.filter((s) => s.sequence > summaryCutoff);
  const usedCallIds = new Set<string>();

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]!;
    const modelParts: ChatPart[] = [{ type: 'text', text: step.thought }];
    const callId = resolveStepFunctionCallId(step, usedCallIds);

    if (
      step.tool?.name &&
      step.tool.outputs !== undefined &&
      Object.keys(step.tool.outputs).length > 0 &&
      callId
    ) {
      modelParts.push({
        type: 'functionCall',
        id: callId,
        name: step.tool.name,
        args: step.tool.inputs,
      });
    }

    messages.push({ role: 'model', parts: modelParts });

    if (
      step.tool?.name &&
      step.tool.outputs !== undefined &&
      Object.keys(step.tool.outputs).length > 0 &&
      callId
    ) {
      const rawOut = step.tool.outputs as Record<string, unknown>;
      const responsePayload = sanitizeToolOutputsForResponse(rawOut);

      let mediaRef: MediaRef | undefined;
      if (stepShouldIncludeReadMedia(i, steps, maxMedia, summaryCutoff)) {
        mediaRef = mediaRefFromReadToolOutputs(
          step.tool.name,
          rawOut,
          dataDir
        );
      }

      const adapterParts = await adapter.buildFunctionResponseWithMedia(
        {
          id: callId,
          name: step.tool.name,
          args: step.tool.inputs,
        },
        responsePayload,
        mediaRef
      );

      const userParts = contentPartsToChatParts(adapterParts, callId);
      if (userParts.length > 0) {
        messages.push({ role: 'user', parts: userParts });
      }
    }
  }

  return {
    systemInstruction,
    messages,
    tools,
  };
}
