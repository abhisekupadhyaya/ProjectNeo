/** No `GEMINI_API_KEY` (or empty) when a call was attempted. */
export class GeminiMissingApiKeyError extends Error {
  constructor(message = 'GEMINI_API_KEY is not set') {
    super(message);
    this.name = 'GeminiMissingApiKeyError';
  }
}

/** Prompt or candidate blocked by safety filters. */
export class GeminiBlockedError extends Error {
  constructor(
    message: string,
    readonly blockReason?: string
  ) {
    super(message);
    this.name = 'GeminiBlockedError';
  }
}

/** HTTP 429 or resource exhausted. */
export class GeminiQuotaError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = 'GeminiQuotaError';
  }
}
