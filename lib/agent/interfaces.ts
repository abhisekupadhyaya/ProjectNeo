import type { ProjectStatus, TraceRunStatus, TraceStep } from '@/lib/store/interfaces';
import type { ContextBuildPolicy } from './trace-to-messages';

export type { ContextBuildPolicy } from './trace-to-messages';

/** Optional hooks for SSE / observability; invoked after persistence. */
export type AgentRuntimeHooks = {
  onStepAppended?(projectId: string, step: TraceStep): void;
  onTraceStatus?(projectId: string, status: TraceRunStatus): void;
  onProjectStatus?(projectId: string, status: ProjectStatus): void;
};

export type AgentRunOptions = {
  signal?: AbortSignal;
  /** When set, skips loading `config/prompts/agent-system.md`. */
  systemInstruction?: string;
  /** Override path for the system prompt markdown file. */
  systemPromptPath?: string;
  /** Passed to {@link AgentLLMClient.completeTurn} as `modelOverride`. */
  geminiModelId?: string;
  /**
   * Used only to select Gemini 2.5 vs 3 adapter via {@link getLLMAdapterForModel}.
   * Defaults to `gemini-3-flash` when omitted.
   */
  llmAdapterModelId?: string;
  contextPolicy?: ContextBuildPolicy;
  hooks?: AgentRuntimeHooks;
};

export interface IAgentRunner {
  run(projectId: string, options?: AgentRunOptions): Promise<void>;
}
