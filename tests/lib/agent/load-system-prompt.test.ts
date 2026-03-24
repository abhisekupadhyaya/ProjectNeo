import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  defaultAgentSystemPromptPath,
  loadAgentSystemPrompt,
} from '@/lib/agent/load-system-prompt';

describe('loadAgentSystemPrompt', () => {
  it('loads and trims a temp file', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 've-prompt-'));
    const p = path.join(dir, 'p.md');
    await fs.writeFile(p, '  hello world  \n', 'utf8');
    const text = await loadAgentSystemPrompt(p);
    expect(text).toBe('hello world');
  });

  it('throws with helpful message when file missing', async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 've-prompt-miss-'));
    const p = path.join(dir, 'missing.md');
    await expect(loadAgentSystemPrompt(p)).rejects.toThrow(
      /Agent system prompt not found/
    );
  });

  it('defaultAgentSystemPromptPath ends with agent-system.md', () => {
    expect(defaultAgentSystemPromptPath()).toMatch(/agent-system\.md$/);
  });
});
