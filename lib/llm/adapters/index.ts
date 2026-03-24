import type { ILLMAdapter } from '@/lib/llm/interfaces';
import { Gemini25Adapter } from './gemini-25-adapter';
import { Gemini3Adapter } from './gemini-3-adapter';

export { Gemini25Adapter } from './gemini-25-adapter';
export { Gemini3Adapter } from './gemini-3-adapter';
export { loadMediaAsBase64 } from './media-load';

/**
 * Select adapter from {@link ILLMAdapter} provider id (for tests or fixed routing).
 */
export function getLLMAdapter(provider: ILLMAdapter['provider']): ILLMAdapter {
  switch (provider) {
    case 'gemini-3':
      return new Gemini3Adapter();
    case 'gemini-2.5':
      return new Gemini25Adapter();
    case 'qwen3-omni':
      throw new Error('qwen3-omni adapter is not implemented');
  }
}

/** Picks a Gemini-family adapter from the configured model id string. */
export function getLLMAdapterForModel(modelId: string): ILLMAdapter {
  const id = modelId.trim().toLowerCase();
  if (id.startsWith('gemini-3')) {
    return new Gemini3Adapter();
  }
  if (id.startsWith('gemini-2.5') || id.startsWith('gemini-2.0')) {
    return new Gemini25Adapter();
  }
  if (id.includes('qwen3-omni')) {
    return getLLMAdapter('qwen3-omni');
  }
  throw new Error(`No LLM adapter registered for model: ${modelId}`);
}
