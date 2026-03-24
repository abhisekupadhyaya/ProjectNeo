import type {
  Content,
  FunctionCall,
  FunctionDeclaration,
  Part,
  Schema,
  Tool,
} from '@google/generative-ai';
import { FunctionCallingMode, SchemaType } from '@google/generative-ai';
import { randomUUID } from 'node:crypto';
import type { ILanguageModelBackend } from '@/lib/llm/backend';
import type {
  ChatCompletionRequest,
  ChatCompletionResult,
  ChatMessage,
  ChatPart,
  CompletionOptions,
  ModelTurn,
  ToolDeclaration,
} from '@/lib/llm/chat-types';
import type { ContentPart } from '@/lib/llm/interfaces';
import { GeminiClient } from './gemini-client';
import { GeminiBlockedError, GeminiQuotaError } from './errors';

/** Default model when no override is passed. */
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

/**
 * Maps neutral chat types to Gemini and parses responses into {@link ModelTurn}.
 */
export class GeminiLanguageModelBackend implements ILanguageModelBackend {
  constructor(
    private readonly gemini: GeminiClient,
    private readonly defaultModelId: string = DEFAULT_GEMINI_MODEL
  ) {}

  async complete(
    request: ChatCompletionRequest,
    options?: CompletionOptions
  ): Promise<ChatCompletionResult> {
    const modelId = options?.modelOverride ?? this.defaultModelId;
    const systemInstruction = resolveSystemInstruction(request);
    const contents = chatMessagesToContents(
      request.messages,
      systemInstruction !== undefined
    );
    const tools = toolsToGemini(request.tools);

    const generationConfig = {
      ...(options?.temperature !== undefined && {
        temperature: options.temperature,
      }),
      ...(options?.maxOutputTokens !== undefined && {
        maxOutputTokens: options.maxOutputTokens,
      }),
    };

    try {
      const toolConfig =
        tools.length > 0
          ? {
              functionCallingConfig: {
                mode: FunctionCallingMode.AUTO,
              },
            }
          : undefined;

      const result = await this.gemini.generateContent(
        {
          model: modelId,
          contents,
          systemInstruction,
          tools: tools.length > 0 ? tools : undefined,
          toolConfig,
          generationConfig:
            Object.keys(generationConfig).length > 0 ? generationConfig : undefined,
        },
        { signal: options?.signal }
      );

      return parseGenerateContentResult(result);
    } catch (e) {
      throw mapGeminiError(e);
    }
  }
}

function mapGeminiError(e: unknown): Error {
  if (e instanceof Error) {
    const msg = e.message.toLowerCase();
    if (
      msg.includes('429') ||
      msg.includes('resource exhausted') ||
      msg.includes('quota')
    ) {
      return new GeminiQuotaError(e.message);
    }
  }
  return e instanceof Error ? e : new Error(String(e));
}

export function resolveSystemInstruction(
  request: ChatCompletionRequest
): string | undefined {
  if (request.systemInstruction?.trim()) {
    return request.systemInstruction.trim();
  }
  const systemTexts = request.messages
    .filter((m) => m.role === 'system')
    .flatMap((m) => m.parts.filter((p): p is Extract<ChatPart, { type: 'text' }> => p.type === 'text'))
    .map((p) => p.text);
  if (systemTexts.length === 0) return undefined;
  return systemTexts.join('\n\n');
}

/**
 * @param omitSystemMessages — when true, drop `role: system` rows (their text is already in `systemInstruction`).
 */
export function chatMessagesToContents(
  messages: ChatMessage[],
  omitSystemMessages: boolean
): Content[] {
  const out: Content[] = [];
  for (const m of messages) {
    if (m.role === 'system') {
      if (omitSystemMessages) {
        continue;
      }
      const text = m.parts
        .filter((p): p is Extract<ChatPart, { type: 'text' }> => p.type === 'text')
        .map((p) => p.text)
        .join('\n');
      if (text) {
        out.push({ role: 'user', parts: [{ text }] });
      }
      continue;
    }
    const role = m.role === 'model' ? 'model' : 'user';
    const parts = m.parts.map(chatPartToGeminiPart).filter(Boolean) as Part[];
    if (parts.length > 0) {
      out.push({ role, parts });
    }
  }
  return out;
}

function chatPartToGeminiPart(part: ChatPart): Part | null {
  switch (part.type) {
    case 'text':
      return { text: part.text };
    case 'inlineData':
      return {
        inlineData: { mimeType: part.mimeType, data: part.data },
      };
    case 'functionCall':
      return {
        functionCall: {
          name: part.name,
          args: part.args as object,
        },
      };
    case 'functionResponse':
      return {
        functionResponse: {
          name: part.name,
          response: part.response as object,
        },
      };
    default:
      return null;
  }
}

function toolsToGemini(decls: ToolDeclaration[] | undefined): Tool[] {
  if (!decls?.length) return [];
  const functionDeclarations: FunctionDeclaration[] = decls.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: normalizeParametersSchema(t.parameters),
  }));
  return [{ functionDeclarations }];
}

/**
 * Ensures Gemini receives a valid top-level OBJECT schema; wraps bare types if needed.
 */
function normalizeParametersSchema(
  parameters: Record<string, unknown>
): FunctionDeclaration['parameters'] {
  const typeVal = parameters.type;
  if (typeVal === 'object' || typeVal === SchemaType.OBJECT) {
    return parameters as unknown as FunctionDeclaration['parameters'];
  }
  return {
    type: SchemaType.OBJECT,
    properties: {
      value: parameters as unknown as Schema,
    },
  } as FunctionDeclaration['parameters'];
}

function parseGenerateContentResult(result: {
  response: {
    candidates?: Array<{ content?: Content }>;
    promptFeedback?: { blockReason?: string; blockReasonMessage?: string };
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  };
}): ChatCompletionResult {
  const res = result.response;
  if (res.promptFeedback?.blockReason) {
    throw new GeminiBlockedError(
      res.promptFeedback.blockReasonMessage ??
        `Prompt blocked: ${res.promptFeedback.blockReason}`,
      res.promptFeedback.blockReason
    );
  }

  const candidate = res.candidates?.[0];
  const parts = candidate?.content?.parts ?? [];

  const texts: string[] = [];
  const calls: FunctionCall[] = [];
  for (const p of parts) {
    if ('text' in p && p.text) {
      texts.push(p.text);
    }
    if ('functionCall' in p && p.functionCall) {
      calls.push(p.functionCall);
    }
  }

  const thoughtText = texts.join('');
  const functionCallCount = calls.length;
  let toolCall: ModelTurn['toolCall'];
  if (calls.length >= 1) {
    const fc = calls[0];
    const runtimeFunctionCallId = (fc as { id?: unknown }).id;
    const toolCallId =
      typeof runtimeFunctionCallId === 'string' &&
      runtimeFunctionCallId.trim().length > 0
        ? runtimeFunctionCallId
        : `fc_${randomUUID()}`;
    toolCall = {
      id: toolCallId,
      name: fc.name,
      args: (fc.args ?? {}) as Record<string, unknown>,
    };
  }

  const usage = res.usageMetadata;
  return {
    turn: { thoughtText, toolCall },
    functionCallCount,
    usage: usage
      ? {
          promptTokens: usage.promptTokenCount,
          candidatesTokens: usage.candidatesTokenCount,
          totalTokens: usage.totalTokenCount,
        }
      : undefined,
    raw: result,
  };
}

/** Matches reconstructed history for tool calls (one call per turn → index 0). */
export function syntheticCallId(name: string, index: number): string {
  return `fc_${name}_${index}`;
}

/**
 * Wrap adapter-produced Gemini-shaped parts as a single user turn.
 * Callers using {@link GeminiLanguageModelBackend} should append this content to `messages` for the next `complete` call.
 *
 * @see AgentLLMClient.buildToolFollowUpParts
 */
export function adapterPartsToUserContent(parts: ContentPart[]): Content {
  return { role: 'user', parts: parts as unknown as Part[] };
}
