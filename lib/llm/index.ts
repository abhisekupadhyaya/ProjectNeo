export type { ILLMAdapter, ContentPart } from './interfaces';
export type { MediaRef } from './media-ref';
export { serializeMediaRefForTrace } from './media-ref';

export type {
  ChatCompletionRequest,
  ChatCompletionResult,
  ChatMessage,
  ChatPart,
  ChatRole,
  CompletionOptions,
  ModelTurn,
  ToolDeclaration,
} from './chat-types';
export { InvalidModelTurnError } from './chat-types';

export type { ILanguageModelBackend } from './backend';

export { AgentLLMClient } from './agent-llm-client';
export type { ToolFollowUpParams } from './agent-llm-client';

export {
  GeminiClient,
  GeminiLanguageModelBackend,
  DEFAULT_GEMINI_MODEL,
  adapterPartsToUserContent,
  resolveSystemInstruction,
  chatMessagesToContents,
  GeminiBlockedError,
  GeminiMissingApiKeyError,
  GeminiQuotaError,
} from './gemini';
export type { GeminiGenerateContentInput } from './gemini';

export {
  Gemini25Adapter,
  Gemini3Adapter,
  getLLMAdapter,
  getLLMAdapterForModel,
  loadMediaAsBase64,
} from './adapters';
