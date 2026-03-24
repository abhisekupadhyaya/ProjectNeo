import { describe, expect, it, vi } from 'vitest';
import { AgentLLMClient } from '@/lib/llm/agent-llm-client';
import type { ILanguageModelBackend } from '@/lib/llm/backend';
import type { ChatCompletionResult } from '@/lib/llm/chat-types';
import { InvalidModelTurnError } from '@/lib/llm/chat-types';
import type { ILLMAdapter } from '@/lib/llm/interfaces';

function mockBackend(result: ChatCompletionResult): ILanguageModelBackend {
  return {
    complete: vi.fn().mockResolvedValue(result),
  };
}

describe('AgentLLMClient', () => {
  it('passes through when at most one function call', async () => {
    const completion: ChatCompletionResult = {
      turn: { thoughtText: 't', toolCall: { id: '1', name: 'x', args: {} } },
      functionCallCount: 1,
    };
    const backend = mockBackend(completion);
    const agent = new AgentLLMClient(backend);
    const out = await agent.completeTurn({
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'hi' }] }],
    });
    expect(out).toEqual(completion);
  });

  it('throws InvalidModelTurnError when functionCallCount > 1', async () => {
    const backend = mockBackend({
      turn: { thoughtText: '' },
      functionCallCount: 2,
    });
    const agent = new AgentLLMClient(backend);
    await expect(
      agent.completeTurn({
        messages: [{ role: 'user', parts: [{ type: 'text', text: 'h' }] }],
      })
    ).rejects.toThrow(InvalidModelTurnError);
  });

  it('does not throw when functionCallCount is undefined', async () => {
    const backend = mockBackend({
      turn: { thoughtText: 'only text' },
    });
    const agent = new AgentLLMClient(backend);
    const out = await agent.completeTurn({
      messages: [{ role: 'user', parts: [{ type: 'text', text: 'h' }] }],
    });
    expect(out.turn.thoughtText).toBe('only text');
  });

  it('buildToolFollowUpParts delegates to adapter', async () => {
    const adapter: ILLMAdapter = {
      provider: 'gemini-2.5',
      buildFunctionResponseWithMedia: vi
        .fn()
        .mockResolvedValue([{ functionResponse: { name: 'n', response: {} } }]),
    };
    const agent = new AgentLLMClient(mockBackend({ turn: { thoughtText: '' } }));
    const parts = await agent.buildToolFollowUpParts(adapter, {
      functionCall: { id: 'id1', name: 'read_image', args: { assetId: 'a' } },
      result: { assetId: 'a' },
    });
    expect(adapter.buildFunctionResponseWithMedia).toHaveBeenCalledWith(
      { id: 'id1', name: 'read_image', args: { assetId: 'a' } },
      { assetId: 'a' },
      undefined
    );
    expect(parts).toHaveLength(1);
  });
});
