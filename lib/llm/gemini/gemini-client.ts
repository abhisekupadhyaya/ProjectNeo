import { GoogleGenerativeAI } from '@google/generative-ai';
import type {
  Content,
  GenerateContentResult,
  GenerationConfig,
  SafetySetting,
  SingleRequestOptions,
  Tool,
  ToolConfig,
} from '@google/generative-ai';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { GeminiMissingApiKeyError } from './errors';

export type GeminiGenerateContentInput = {
  model: string;
  contents: Content[];
  systemInstruction?: string;
  tools?: Tool[];
  toolConfig?: ToolConfig;
  generationConfig?: GenerationConfig;
  safetySettings?: SafetySetting[];
};

/**
 * Thin wrapper around `@google/generative-ai` for any app feature.
 * No agent, trace, or MediaRef types.
 */
export class GeminiClient {
  constructor(private readonly config: IConfigLoader) {}

  private getClient(): GoogleGenerativeAI {
    const key = this.config.getGeminiApiKey();
    if (!key?.trim()) {
      throw new GeminiMissingApiKeyError();
    }
    return new GoogleGenerativeAI(key.trim());
  }

  /**
   * Single non-streaming generateContent. Pass `signal` via `requestOptions`.
   */
  async generateContent(
    input: GeminiGenerateContentInput,
    requestOptions?: SingleRequestOptions
  ): Promise<GenerateContentResult> {
    const genAI = this.getClient();
    const model = genAI.getGenerativeModel({
      model: input.model,
      systemInstruction: input.systemInstruction,
      tools: input.tools,
      toolConfig: input.toolConfig,
      generationConfig: input.generationConfig,
      safetySettings: input.safetySettings,
    });
    return model.generateContent({ contents: input.contents }, requestOptions);
  }
}
