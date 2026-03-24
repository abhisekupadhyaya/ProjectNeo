import type { ContentPart, ILLMAdapter } from '@/lib/llm/interfaces';
import type { MediaRef } from '@/lib/llm/media-ref';
import { loadMediaAsBase64 } from './media-load';

/**
 * Gemini 2.5 / 2.0: function response part plus sibling {@link inlineData} in the same user turn.
 */
export class Gemini25Adapter implements ILLMAdapter {
  readonly provider = 'gemini-2.5' as const;

  async buildFunctionResponseWithMedia(
    functionCall: { id: string; name: string; args: Record<string, unknown> },
    functionResponse: Record<string, unknown>,
    mediaRef?: MediaRef
  ): Promise<ContentPart[]> {
    const parts: ContentPart[] = [
      {
        functionResponse: {
          name: functionCall.name,
          response: {
            ...functionResponse,
            _functionCallId: functionCall.id,
          } as object,
        },
      },
    ];

    if (mediaRef) {
      const data = await loadMediaAsBase64(mediaRef);
      parts.push({
        inlineData: {
          mimeType: mediaRef.mimeType,
          data,
        },
      });
    }

    return parts;
  }
}
