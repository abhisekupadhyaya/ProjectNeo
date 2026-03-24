import fs from 'fs/promises';
import path from 'path';

/**
 * Load the agent system prompt from a UTF-8 markdown file (trimmed).
 * Default path: `{cwd}/config/prompts/agent-system.md`
 */
export async function loadAgentSystemPrompt(
  filePath?: string
): Promise<string> {
  const resolved = filePath?.trim() || defaultAgentSystemPromptPath();
  try {
    const raw = await fs.readFile(resolved, 'utf8');
    const text = raw.trim();
    if (!text) {
      throw new Error(`Agent system prompt file is empty: ${resolved}`);
    }
    return text;
  } catch (e) {
    if (
      e &&
      typeof e === 'object' &&
      'code' in e &&
      (e as NodeJS.ErrnoException).code === 'ENOENT'
    ) {
      throw new Error(
        `Agent system prompt not found: ${resolved}. Create it or pass systemInstruction.`
      );
    }
    throw e;
  }
}

export function defaultAgentSystemPromptPath(): string {
  return path.join(process.cwd(), 'config', 'prompts', 'agent-system.md');
}
