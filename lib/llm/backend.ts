import type {
  ChatCompletionRequest,
  ChatCompletionResult,
  CompletionOptions,
} from './chat-types';

/**
 * Provider-neutral completion API. Implemented by {@link GeminiLanguageModelBackend}.
 */
export interface ILanguageModelBackend {
  complete(
    request: ChatCompletionRequest,
    options?: CompletionOptions
  ): Promise<ChatCompletionResult>;
}
