/**
 * Provider-neutral chat types for {@link ILanguageModelBackend} and {@link AgentLLMClient}.
 * No project or trace store types.
 */

export type ChatRole = 'system' | 'user' | 'model';

/** One segment of a message; mapped to Gemini `Part` by the Gemini language backend. */
export type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'inlineData'; mimeType: string; data: string }
  | {
      type: 'functionCall';
      id: string;
      name: string;
      args: Record<string, unknown>;
    }
  | {
      type: 'functionResponse';
      id: string;
      name: string;
      response: Record<string, unknown>;
    };

export interface ChatMessage {
  role: ChatRole;
  parts: ChatPart[];
}

/** OpenAPI-style JSON Schema object for tool parameters (Gemini subset). */
export interface ToolDeclaration {
  name: string;
  description?: string;
  /** e.g. `{ type: 'object', properties: {...}, required?: [...] }` */
  parameters: Record<string, unknown>;
}

export interface ChatCompletionRequest {
  messages: ChatMessage[];
  tools?: ToolDeclaration[];
  /**
   * When set, sent as Gemini `systemInstruction` (recommended).
   * If omitted, `role: system` messages are concatenated into a single system instruction.
   */
  systemInstruction?: string;
}

export interface CompletionOptions {
  signal?: AbortSignal;
  temperature?: number;
  maxOutputTokens?: number;
  /** Overrides default model id from backend constructor. */
  modelOverride?: string;
}

export interface ModelTurn {
  thoughtText: string;
  toolCall?: {
    id: string;
    name: string;
    args: Record<string, unknown>;
  };
}

export interface ChatCompletionResult {
  turn: ModelTurn;
  usage?: {
    promptTokens?: number;
    candidatesTokens?: number;
    totalTokens?: number;
  };
  /** For debugging / tests. */
  raw?: unknown;
  /**
   * Number of function calls in the first candidate; backends with tools should set this.
   * {@link AgentLLMClient} rejects when this is greater than 1.
   */
  functionCallCount?: number;
}

/** Model returned more than one function call in a single turn (spine contract). */
export class InvalidModelTurnError extends Error {
  constructor(
    readonly functionCallCount: number,
    message = `Expected at most one function call per turn; got ${functionCallCount}`
  ) {
    super(message);
    this.name = 'InvalidModelTurnError';
  }
}
