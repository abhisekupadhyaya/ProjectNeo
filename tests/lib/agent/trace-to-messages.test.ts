import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildChatCompletionRequestFromTrace } from '@/lib/agent/trace-to-messages';
import { Gemini25Adapter } from '@/lib/llm/adapters/gemini-25-adapter';
import type { ChatPart } from '@/lib/llm/chat-types';
import type { Trace } from '@/lib/store/interfaces';
import { TRACE_DOCUMENT_VERSION } from '@/lib/store/interfaces';

function countInlineData(messages: { parts: ChatPart[] }[]): number {
  let n = 0;
  for (const m of messages) {
    for (const p of m.parts) {
      if (p.type === 'inlineData') {
        n += 1;
      }
    }
  }
  return n;
}

describe('buildChatCompletionRequestFromTrace', () => {
  let dataDir: string;

  afterEach(async () => {
    if (dataDir) {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it('builds user brief and model + user turns for read_image with media', async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-t2m-'));
    const rel = path.join('media', 'images', 'aid.jpg');
    const abs = path.join(dataDir, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), 'utf8');

    const trace: Trace = {
      version: TRACE_DOCUMENT_VERSION,
      projectId: 'p1',
      startedAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
      status: 'running',
      steps: [
        {
          id: 'st1',
          sequence: 1,
          timestamp: new Date().toISOString(),
          thought: 'Inspect keyframe',
          status: 'completed',
          tool: {
            name: 'read_image',
            inputs: { assetId: 'aid' },
            outputs: {
              assetId: 'aid',
              assetType: 'image',
              mimeType: 'image/jpeg',
              pathRelativeToDataDir: rel.replace(/\\/g, '/'),
            },
          },
        },
      ],
    };

    const req = await buildChatCompletionRequestFromTrace({
      systemInstruction: 'You are an agent',
      userBrief: 'Brief here',
      trace,
      dataDir,
      adapter: new Gemini25Adapter(),
      policy: { maxMediaSteps: 3 },
    });

    expect(req.systemInstruction).toBe('You are an agent');
    expect(req.messages[0]?.parts[0]).toMatchObject({
      type: 'text',
      text: 'Brief here',
    });
    expect(countInlineData(req.messages)).toBeGreaterThanOrEqual(1);
  });

  it('elides inline media for older read_image when maxMediaSteps is 1', async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-t2m-win-'));
    const mkImg = async (id: string) => {
      const rel = path.join('media', 'images', `${id}.jpg`);
      const abs = path.join(dataDir, rel);
      await mkdir(path.dirname(abs), { recursive: true });
      await writeFile(abs, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), 'utf8');
      return rel.replace(/\\/g, '/');
    };

    const r1 = await mkImg('a');
    const r2 = await mkImg('b');

    const trace: Trace = {
      version: TRACE_DOCUMENT_VERSION,
      projectId: 'p1',
      startedAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
      status: 'running',
      steps: [
        {
          id: 's1',
          sequence: 1,
          timestamp: new Date().toISOString(),
          thought: 'first',
          status: 'completed',
          tool: {
            name: 'read_image',
            inputs: { assetId: 'a' },
            outputs: {
              assetId: 'a',
              assetType: 'image',
              mimeType: 'image/jpeg',
              pathRelativeToDataDir: r1,
            },
          },
        },
        {
          id: 's2',
          sequence: 2,
          timestamp: new Date().toISOString(),
          thought: 'second',
          status: 'completed',
          tool: {
            name: 'read_image',
            inputs: { assetId: 'b' },
            outputs: {
              assetId: 'b',
              assetType: 'image',
              mimeType: 'image/jpeg',
              pathRelativeToDataDir: r2,
            },
          },
        },
      ],
    };

    const req = await buildChatCompletionRequestFromTrace({
      systemInstruction: 'sys',
      userBrief: 'brief',
      trace,
      dataDir,
      adapter: new Gemini25Adapter(),
      policy: { maxMediaSteps: 1 },
    });

    expect(countInlineData(req.messages)).toBe(1);
  });

  it('uses persisted functionCallId on replay', async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-t2m-fc-'));
    const trace: Trace = {
      version: TRACE_DOCUMENT_VERSION,
      projectId: 'p1',
      startedAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
      status: 'running',
      steps: [
        {
          id: 's1',
          sequence: 1,
          timestamp: new Date().toISOString(),
          thought: 't',
          status: 'completed',
          tool: {
            name: 'generate_image',
            functionCallId: 'custom_fc',
            inputs: { prompt: 'x' },
            outputs: { assetId: 'z', assetType: 'image' },
          },
        },
      ],
    };

    const req = await buildChatCompletionRequestFromTrace({
      systemInstruction: 'sys',
      userBrief: 'brief',
      trace,
      dataDir,
      adapter: new Gemini25Adapter(),
    });

    const modelMsg = req.messages.find(
      (m) => m.role === 'model' && m.parts.some((p) => p.type === 'functionCall')
    );
    const fc = modelMsg?.parts.find((p) => p.type === 'functionCall');
    expect(fc?.type === 'functionCall' ? fc.id : '').toBe('custom_fc');
  });

  it('falls back to sequence-based functionCallId when missing', async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-t2m-fallback-'));
    const trace: Trace = {
      version: TRACE_DOCUMENT_VERSION,
      projectId: 'p1',
      startedAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
      status: 'running',
      steps: [
        {
          id: 's1',
          sequence: 7,
          timestamp: new Date().toISOString(),
          thought: 't',
          status: 'completed',
          tool: {
            name: 'generate_image',
            inputs: { prompt: 'x' },
            outputs: { assetId: 'z', assetType: 'image' },
          },
        },
      ],
    };

    const req = await buildChatCompletionRequestFromTrace({
      systemInstruction: 'sys',
      userBrief: 'brief',
      trace,
      dataDir,
      adapter: new Gemini25Adapter(),
    });

    const modelMsg = req.messages.find(
      (m) => m.role === 'model' && m.parts.some((p) => p.type === 'functionCall')
    );
    const fc = modelMsg?.parts.find((p) => p.type === 'functionCall');
    expect(fc?.type === 'functionCall' ? fc.id : '').toBe('fc_generate_image_7');
  });

  it('deduplicates repeated persisted functionCallId values on replay', async () => {
    dataDir = await mkdtemp(path.join(os.tmpdir(), 've-t2m-dedupe-'));
    const trace: Trace = {
      version: TRACE_DOCUMENT_VERSION,
      projectId: 'p1',
      startedAt: new Date().toISOString(),
      lastUpdatedAt: new Date().toISOString(),
      status: 'running',
      steps: [
        {
          id: 's1',
          sequence: 1,
          timestamp: new Date().toISOString(),
          thought: 'a',
          status: 'completed',
          tool: {
            name: 'generate_image',
            functionCallId: 'dup_fc',
            inputs: { prompt: 'x' },
            outputs: { assetId: 'z', assetType: 'image' },
          },
        },
        {
          id: 's2',
          sequence: 2,
          timestamp: new Date().toISOString(),
          thought: 'b',
          status: 'completed',
          tool: {
            name: 'generate_video',
            functionCallId: 'dup_fc',
            inputs: { imageAssetId: 'z', motionPrompt: 'pan' },
            outputs: { assetId: 'v1', assetType: 'video' },
          },
        },
      ],
    };

    const req = await buildChatCompletionRequestFromTrace({
      systemInstruction: 'sys',
      userBrief: 'brief',
      trace,
      dataDir,
      adapter: new Gemini25Adapter(),
    });

    const modelFunctionCallIds = req.messages
      .filter((m) => m.role === 'model')
      .flatMap((m) =>
        m.parts
          .filter((p) => p.type === 'functionCall')
          .map((p) => (p.type === 'functionCall' ? p.id : ''))
      );
    expect(modelFunctionCallIds).toEqual(['dup_fc', 'fc_generate_video_2']);

    const userFunctionResponseIds = req.messages
      .filter((m) => m.role === 'user')
      .flatMap((m) =>
        m.parts
          .filter((p) => p.type === 'functionResponse')
          .map((p) => (p.type === 'functionResponse' ? p.id : ''))
      );
    expect(userFunctionResponseIds).toEqual(['dup_fc', 'fc_generate_video_2']);
  });
});
