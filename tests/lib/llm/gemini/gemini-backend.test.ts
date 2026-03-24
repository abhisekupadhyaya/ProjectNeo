import { describe, expect, it, vi } from 'vitest';
import {
  GeminiLanguageModelBackend,
  chatMessagesToContents,
  resolveSystemInstruction,
} from '@/lib/llm/gemini/gemini-backend';
import type { ChatCompletionRequest } from '@/lib/llm/chat-types';
import { GeminiClient } from '@/lib/llm/gemini/gemini-client';

describe('resolveSystemInstruction', () => {
  it('prefers explicit systemInstruction on request', () => {
    const req: ChatCompletionRequest = {
      systemInstruction: 'from field',
      messages: [
        {
          role: 'system',
          parts: [{ type: 'text', text: 'from message' }],
        },
      ],
    };
    expect(resolveSystemInstruction(req)).toBe('from field');
  });

  it('merges system role messages when field absent', () => {
    const req: ChatCompletionRequest = {
      messages: [
        { role: 'system', parts: [{ type: 'text', text: 'a' }] },
        { role: 'system', parts: [{ type: 'text', text: 'b' }] },
      ],
    };
    expect(resolveSystemInstruction(req)).toBe('a\n\nb');
  });
});

describe('chatMessagesToContents', () => {
  it('omits system rows when omitSystemMessages is true', () => {
    const contents = chatMessagesToContents(
      [
        { role: 'system', parts: [{ type: 'text', text: 's' }] },
        { role: 'user', parts: [{ type: 'text', text: 'u' }] },
      ],
      true
    );
    expect(contents).toEqual([
      { role: 'user', parts: [{ text: 'u' }] },
    ]);
  });

  it('maps model role', () => {
    const contents = chatMessagesToContents(
      [
        { role: 'model', parts: [{ type: 'text', text: 'm' }] },
      ],
      false
    );
    expect(contents).toEqual([{ role: 'model', parts: [{ text: 'm' }] }]);
  });
});

describe('GeminiLanguageModelBackend', () => {
  it('maps response to ModelTurn and functionCallCount', async () => {
    const gemini = {
      generateContent: vi.fn().mockResolvedValue({
        response: {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { text: 'thinking' },
                  { functionCall: { name: 'foo', args: { x: 1 } } },
                ],
              },
            },
          ],
          usageMetadata: {
            promptTokenCount: 10,
            candidatesTokenCount: 5,
            totalTokenCount: 15,
          },
        },
      }),
    } as unknown as GeminiClient;

    const backend = new GeminiLanguageModelBackend(gemini, 'gemini-2.5-flash');
    const result = await backend.complete({
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
      tools: [
        {
          name: 'foo',
          description: 'd',
          parameters: {
            type: 'object',
            properties: {},
          },
        },
      ],
    });

    expect(result.turn.thoughtText).toBe('thinking');
    expect(result.turn.toolCall?.name).toBe('foo');
    expect(result.turn.toolCall?.args).toEqual({ x: 1 });
    expect(result.turn.toolCall?.id).toMatch(/^fc_[0-9a-f-]{36}$/);
    expect(result.functionCallCount).toBe(1);
    expect(result.usage?.promptTokens).toBe(10);
    expect(gemini.generateContent).toHaveBeenCalled();
  });

  it('preserves functionCall id from SDK response when available', async () => {
    const gemini = {
      generateContent: vi.fn().mockResolvedValue({
        response: {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { text: 'thinking' },
                  {
                    functionCall: {
                      id: 'from-sdk',
                      name: 'foo',
                      args: { x: 1 },
                    },
                  },
                ],
              },
            },
          ],
        },
      }),
    } as unknown as GeminiClient;

    const backend = new GeminiLanguageModelBackend(gemini, 'gemini-2.5-flash');
    const result = await backend.complete({
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
      tools: [
        {
          name: 'foo',
          description: 'd',
          parameters: {
            type: 'object',
            properties: {},
          },
        },
      ],
    });

    expect(result.turn.toolCall?.id).toBe('from-sdk');
  });

  it('passes merged generationConfig and model override', async () => {
    const gemini = {
      generateContent: vi.fn().mockResolvedValue({
        response: {
          candidates: [
            { content: { role: 'model', parts: [{ text: '' }] } },
          ],
        },
      }),
    } as unknown as GeminiClient;

    const backend = new GeminiLanguageModelBackend(gemini, 'default-model');
    await backend.complete(
      { messages: [{ role: 'user', parts: [{ type: 'text', text: 'x' }] }] },
      {
        modelOverride: 'other-model',
        temperature: 0.2,
        maxOutputTokens: 100,
      }
    );

    const call = gemini.generateContent.mock.calls[0][0] as {
      model: string;
      generationConfig: { temperature?: number; maxOutputTokens?: number };
    };
    expect(call.model).toBe('other-model');
    expect(call.generationConfig?.temperature).toBe(0.2);
    expect(call.generationConfig?.maxOutputTokens).toBe(100);
  });

  it('counts multiple function calls for AgentLLMClient to reject', async () => {
    const gemini = {
      generateContent: vi.fn().mockResolvedValue({
        response: {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  { functionCall: { name: 'a', args: {} } },
                  { functionCall: { name: 'b', args: {} } },
                ],
              },
            },
          ],
        },
      }),
    } as unknown as GeminiClient;

    const backend = new GeminiLanguageModelBackend(gemini, 'm');
    const result = await backend.complete({
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'h' }] }],
    });
    expect(result.functionCallCount).toBe(2);
    expect(result.turn.toolCall?.name).toBe('a');
  });
});
