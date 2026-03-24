import type { MediaRef } from './media-ref';

/** Provider-native message parts (Gemini / Qwen); concrete adapters map these to SDK types. */
export type ContentPart = Record<string, unknown>;

/**
 * Maps tool function responses + optional media into provider message parts.
 * Concrete adapters per provider are implemented separately.
 */
export interface ILLMAdapter {
  readonly provider: 'gemini-3' | 'gemini-2.5' | 'qwen3-omni';

  buildFunctionResponseWithMedia(
    functionCall: { id: string; name: string; args: Record<string, unknown> },
    functionResponse: Record<string, unknown>,
    mediaRef?: MediaRef
  ): Promise<ContentPart[]>;
}
