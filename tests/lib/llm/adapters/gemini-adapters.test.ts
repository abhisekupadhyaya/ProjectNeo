import { writeFile } from 'fs/promises';
import { mkdtemp, rm } from 'fs/promises';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  Gemini25Adapter,
  Gemini3Adapter,
  getLLMAdapter,
  getLLMAdapterForModel,
} from '@/lib/llm/adapters/index';

describe('Gemini25Adapter', () => {
  it('returns functionResponse and optional inlineData for media', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 've-llm-'));
    const imgPath = path.join(dir, 'x.png');
    await writeFile(imgPath, Buffer.from([0x89, 0x50, 0x4e, 0x47]));

    const adapter = new Gemini25Adapter();
    const parts = await adapter.buildFunctionResponseWithMedia(
      { id: 'c1', name: 'read_image', args: { assetId: 'a1' } },
      { assetId: 'a1', assetType: 'image' },
      {
        assetId: 'a1',
        assetType: 'image',
        path: imgPath,
        mimeType: 'image/png',
      }
    );

    expect(parts).toHaveLength(2);
    expect(parts[0]).toMatchObject({
      functionResponse: {
        name: 'read_image',
        response: expect.objectContaining({
          assetId: 'a1',
          _functionCallId: 'c1',
        }),
      },
    });
    expect(parts[1]).toMatchObject({
      inlineData: {
        mimeType: 'image/png',
        data: Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64'),
      },
    });

    await rm(dir, { recursive: true, force: true });
  });
});

describe('getLLMAdapterForModel', () => {
  it('selects Gemini3Adapter for gemini-3 prefix', () => {
    expect(getLLMAdapterForModel('gemini-3-pro-preview')).toBeInstanceOf(
      Gemini3Adapter
    );
  });

  it('selects Gemini25Adapter for gemini-2.5 prefix', () => {
    expect(getLLMAdapterForModel('gemini-2.5-flash')).toBeInstanceOf(
      Gemini25Adapter
    );
  });

  it('throws for unknown model', () => {
    expect(() => getLLMAdapterForModel('unknown-model')).toThrow(
      /No LLM adapter registered/
    );
  });
});

describe('getLLMAdapter', () => {
  it('throws for qwen3-omni', () => {
    expect(() => getLLMAdapter('qwen3-omni')).toThrow(/not implemented/);
  });
});
