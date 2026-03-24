import type { ContentPart, ILLMAdapter } from '@/lib/llm/interfaces';
import type { MediaRef } from '@/lib/llm/media-ref';
import { loadMediaAsBase64 } from './media-load';

/**
 * Gemini 3.x-oriented layout: rich {@link functionResponse} payload plus explicit inline media sibling.
 * Refine when the production Gemini 3 tool-response schema is finalized.
 */
export class Gemini3Adapter implements ILLMAdapter {
  readonly provider = 'gemini-3' as const;

  async buildFunctionResponseWithMedia(
    functionCall: { id: string; name: string; args: Record<string, unknown> },
    functionResponse: Record<string, unknown>,
    mediaRef?: MediaRef
  ): Promise<ContentPart[]> {
    const response: Record<string, unknown> = {
      ...functionResponse,
      _functionCallId: functionCall.id,
      _media: mediaRef
        ? {
            assetId: mediaRef.assetId,
            assetType: mediaRef.assetType,
            mimeType: mediaRef.mimeType,
          }
        : undefined,
    };

    const parts: ContentPart[] = [
      {
        functionResponse: {
          name: functionCall.name,
          response: response as object,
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
