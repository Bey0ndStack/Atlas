import {
  LlmAbortedError,
  LlmProviderError,
  type LlmProvider,
  type LlmRawResponse,
  type LlmRequest,
  type LlmStreamHandlers,
} from "../types";

/**
 * Deterministic test provider (ADR-0013). Replays queued responses in order; refuses to exist in production.
 * Records every request so tests can assert on prompts (e.g. that user text never enters `system`).
 */
export class FixtureProvider implements LlmProvider {
  readonly id = "fixture" as const;
  readonly requests: LlmRequest[] = [];
  private readonly queue: (string | Error)[] = [];

  constructor(
    readonly model = "fixture-1",
    private readonly pieceSize = 7,
  ) {
    if (process.env.NODE_ENV === "production")
      throw new Error("FixtureProvider is not allowed in production");
  }

  enqueue(...responses: (string | object | Error)[]) {
    for (const r of responses)
      this.queue.push(typeof r === "string" || r instanceof Error ? r : JSON.stringify(r));
    return this;
  }

  private take(req: LlmRequest): string {
    if (req.signal?.aborted) throw new LlmAbortedError(this.id);
    this.requests.push(req);
    const next = this.queue.shift();
    if (next === undefined) throw new LlmProviderError(this.id, "no fixture response queued", false);
    if (next instanceof Error) throw next;
    return next;
  }

  async complete(req: LlmRequest): Promise<LlmRawResponse> {
    const text = this.take(req);
    return { text, provider: this.id, model: this.model, usage: { inputTokens: 10, outputTokens: 20 } };
  }

  /**
   * Replays the scripted answer in small pieces, like a model writing it. `pieceSize` characters per piece and an
   * optional pause (ATLAS_AI_FIXTURE_STREAM_MS) let local runs and tests see the answer arrive progressively.
   */
  async stream(req: LlmRequest, { onText }: LlmStreamHandlers): Promise<LlmRawResponse> {
    const text = this.take(req);
    const pause = Number(process.env.ATLAS_AI_FIXTURE_STREAM_MS ?? 0);
    for (let i = 0; i < text.length; i += this.pieceSize) {
      if (req.signal?.aborted) throw new LlmAbortedError(this.id);
      onText(text.slice(i, i + this.pieceSize));
      if (pause > 0) await new Promise((r) => setTimeout(r, pause));
    }
    if (req.signal?.aborted) throw new LlmAbortedError(this.id);
    return { text, provider: this.id, model: this.model, usage: { inputTokens: 10, outputTokens: 20 } };
  }
}
