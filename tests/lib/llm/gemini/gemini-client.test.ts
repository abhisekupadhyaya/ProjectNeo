import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { IConfigLoader } from '@/lib/config/interfaces';
import { GeminiClient } from '@/lib/llm/gemini/gemini-client';
import { GeminiMissingApiKeyError } from '@/lib/llm/gemini/errors';

const mockGenerateContent = vi.fn();

vi.mock('@google/generative-ai', () => {
  return {
    GoogleGenerativeAI: class {
      getGenerativeModel() {
        return {
          generateContent: mockGenerateContent,
        };
      }
    },
  };
});

class KeyConfig implements IConfigLoader {
  constructor(private readonly key: string | undefined) {}
  getDataDir(): string {
    return '/tmp';
  }
  getReplicateApiToken(): string | undefined {
    return undefined;
  }
  getGeminiApiKey(): string | undefined {
    return this.key;
  }
  getConfigDir(): string {
    return '/tmp/config';
  }
}

describe('GeminiClient', () => {
  beforeEach(() => {
    mockGenerateContent.mockReset();
    mockGenerateContent.mockResolvedValue({
      response: {
        candidates: [
          {
            content: { role: 'model', parts: [{ text: 'ok' }] },
          },
        ],
      },
    });
  });

  it('throws when API key is missing', async () => {
    const client = new GeminiClient(new KeyConfig(undefined));
    await expect(
      client.generateContent({
        model: 'gemini-2.5-flash',
        contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
      })
    ).rejects.toThrow(GeminiMissingApiKeyError);
  });

  it('calls generateContent with contents', async () => {
    const client = new GeminiClient(new KeyConfig('fake-key'));
    const contents = [{ role: 'user', parts: [{ text: 'hello' }] }];
    await client.generateContent({
      model: 'gemini-2.5-flash',
      contents,
      systemInstruction: 'sys',
    });
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(mockGenerateContent).toHaveBeenCalledWith({ contents }, undefined);
  });

  it('forwards AbortSignal in request options', async () => {
    const client = new GeminiClient(new KeyConfig('fake-key'));
    const ac = new AbortController();
    await client.generateContent(
      {
        model: 'm',
        contents: [{ role: 'user', parts: [{ text: 'x' }] }],
      },
      { signal: ac.signal }
    );
    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.any(Object),
      expect.objectContaining({ signal: ac.signal })
    );
  });
});
