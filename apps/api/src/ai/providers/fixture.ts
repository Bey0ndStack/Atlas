import { LlmProviderError, type LlmProvider, type LlmRawResponse, type LlmRequest } from "../types";

/**
 * Deterministic test provider (ADR-0013). Replays queued responses in order; refuses to exist in production.
 * Records every request so tests can assert on prompts (e.g. that user text never enters `system`).
 */
export class FixtureProvider implements LlmProvider {
  readonly id = "fixture" as const;
  readonly requests: LlmRequest[] = [];
  private readonly queue: (string | Error)[] = [];

  constructor(readonly model = "fixture-1") {
    if (process.env.NODE_ENV === "production")
      throw new Error("FixtureProvider is not allowed in production");
  }

  enqueue(...responses: (string | object | Error)[]) {
    for (const r of responses)
      this.queue.push(typeof r === "string" || r instanceof Error ? r : JSON.stringify(r));
    return this;
  }

  async complete(req: LlmRequest): Promise<LlmRawResponse> {
    this.requests.push(req);
    const next = this.queue.shift();
    if (next === undefined) throw new LlmProviderError(this.id, "no fixture response queued", false);
    if (next instanceof Error) throw next;
    return { text: next, provider: this.id, model: this.model, usage: { inputTokens: 10, outputTokens: 20 } };
  }
}
