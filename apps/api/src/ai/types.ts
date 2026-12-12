import type { z } from "zod";

/** Provider ids. Adding one means adding an adapter and an entry in config (ADR-0013). */
export const PROVIDER_IDS = ["anthropic", "openai", "gemini", "xai", "fixture"] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type LlmRequest = {
  /** System instructions. Never contains user or retrieved content (prompt-injection boundary). */
  system: string;
  messages: ChatMessage[];
  /** JSON Schema describing the expected output, sent to providers that support structured output. */
  jsonSchema: Record<string, unknown>;
  schemaName: string;
  maxOutputTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  /** Aborts the provider call (e.g. the user pressed Stop). An aborted call throws LlmAbortedError. */
  signal?: AbortSignal;
};

export type LlmStreamHandlers = {
  /** Raw model text as it is produced: pieces of the JSON answer, in order. Display-only; never persisted. */
  onText: (chunk: string) => void;
};

export type LlmUsage = { inputTokens: number; outputTokens: number };

export type LlmRawResponse = { text: string; usage: LlmUsage; model: string; provider: ProviderId };

export interface LlmProvider {
  readonly id: ProviderId;
  readonly model: string;
  /** Returns the model's raw text (expected to be JSON). Throws LlmProviderError on transport/API failure. */
  complete(req: LlmRequest): Promise<LlmRawResponse>;
  /**
   * Optional. Same contract and result as complete(), but also reports the raw text while it is generated so a UI
   * can show the answer being written. Providers without it are simply used through complete().
   */
  stream?(req: LlmRequest, handlers: LlmStreamHandlers): Promise<LlmRawResponse>;
}

export class LlmProviderError extends Error {
  constructor(
    public readonly provider: ProviderId,
    message: string,
    /** Whether retrying the same provider may succeed (timeouts, 429, 5xx). */
    public readonly retryable: boolean,
    public readonly status?: number,
  ) {
    super(`[${provider}] ${message}`);
    this.name = "LlmProviderError";
  }
}

/** The caller cancelled the request. Never retried and never falls back to another provider. */
export class LlmAbortedError extends Error {
  constructor(public readonly provider: ProviderId) {
    super(`[${provider}] request cancelled`);
    this.name = "LlmAbortedError";
  }
}

export class LlmOutputError extends Error {
  constructor(
    public readonly provider: ProviderId,
    public readonly issues: string[],
  ) {
    super(`[${provider}] model output failed validation after repairs: ${issues.slice(0, 3).join("; ")}`);
    this.name = "LlmOutputError";
  }
}

export type StructuredResult<T> = {
  data: T;
  provider: ProviderId;
  model: string;
  usage: LlmUsage;
  attempts: number;
};

export type StructuredRequest<S extends z.ZodType> = Omit<LlmRequest, "jsonSchema"> & { schema: S };
