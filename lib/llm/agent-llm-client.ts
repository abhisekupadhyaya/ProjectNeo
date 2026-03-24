import type { ILanguageModelBackend } from './backend';
import type {
  ChatCompletionRequest,
  ChatCompletionResult,
  CompletionOptions,
} from './chat-types';
import { InvalidModelTurnError } from './chat-types';
import type { ContentPart, ILLMAdapter } from './interfaces';
import type { MediaRef } from './media-ref';

export type ToolFollowUpParams = {
  functionCall: { id: string; name: string; args: Record<string, unknown> };
  result: Record<string, unknown>;
  mediaRef?: MediaRef;
};

/**
 * Agent-facing LLM helper: enforces at most one function call per turn (spine contract)
 * and delegates multimodal tool follow-ups to {@link ILLMAdapter}.
 */
export class AgentLLMClient {
  constructor(
    private readonly backend: ILanguageModelBackend,
    private readonly defaultOptions?: CompletionOptions
  ) {}

  async completeTurn(
    request: ChatCompletionRequest,
    options?: CompletionOptions
  ): Promise<ChatCompletionResult> {
    const merged = mergeCompletionOptions(this.defaultOptions, options);
    const result = await this.backend.complete(request, merged);
    const n = result.functionCallCount ?? 0;
    if (n > 1) {
      throw new InvalidModelTurnError(n);
    }
    return result;
  }

  /**
   * Build Gemini-shaped parts for the tool result turn; use {@link adapterPartsToUserContent}
   * from the Gemini backend module to append to the next request.
   */
  async buildToolFollowUpParts(
    adapter: ILLMAdapter,
    params: ToolFollowUpParams
  ): Promise<ContentPart[]> {
    return adapter.buildFunctionResponseWithMedia(
      {
        id: params.functionCall.id,
        name: params.functionCall.name,
        args: params.functionCall.args,
      },
      params.result,
      params.mediaRef
    );
  }
}

function mergeCompletionOptions(
  base?: CompletionOptions,
  override?: CompletionOptions
): CompletionOptions | undefined {
  if (!base && !override) return undefined;
  return { ...base, ...override };
}
