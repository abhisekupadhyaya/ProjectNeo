/** Resolves filesystem paths for persisted data (projects, traces, assets). */
export interface IConfigLoader {
  getDataDir(): string;
  /** App config root (`CONFIG_DIR` or `<cwd>/config`) for rubric, prompts, etc. */
  getConfigDir(): string;
  /** Replicate API token from `REPLICATE_API_TOKEN`; undefined if unset. */
  getReplicateApiToken(): string | undefined;
  /** Google AI API key from `GEMINI_API_KEY`; undefined if unset. */
  getGeminiApiKey(): string | undefined;
}
