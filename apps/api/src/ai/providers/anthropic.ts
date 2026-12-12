import {
  LlmAbortedError,
  LlmProviderError,
  type LlmProvider,
  type LlmRawResponse,
  type LlmRequest,
  type LlmStreamHandlers,
} from "../types";
import { readSse } from "../sse";
import { postJson, postStream } from "./http";

type AnthropicResponse = {
  model?: string;
  content?: { type: string; text?: string; input?: unknown; name?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
};

/** Streaming event payloads we read (https://docs.claude.com/en/api/messages-streaming). Unknown ones are skipped. */
type StreamEvent = {
  type: string;
  index?: number;
  message?: { model?: string; usage?: { input_tokens?: number; output_tokens?: number } };
  content_block?: { type: string };
  delta?: { type?: string; text?: string; partial_json?: string };
  usage?: { output_tokens?: number };
  error?: { type?: string; message?: string };
};

/**
 * Anthropic Messages API. Structured output is obtained by forcing a single tool call whose input_schema is
 * the expected JSON Schema; the tool input is returned as JSON text.
 */
export class AnthropicProvider implements LlmProvider {
  readonly id = "anthropic" as const;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly baseUrl = "https://api.anthropic.com",
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  private headers() {
    return { "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" };
  }

  private body(req: LlmRequest, stream: boolean) {
    const tool = { name: req.schemaName, description: "Return the result.", input_schema: req.jsonSchema };
    // Current Claude models reject `temperature` ("deprecated for this model") and some reject a forced
    // `tool_choice` ("type tool and any are not supported"), verified against claude-sonnet-5-5 and
    // claude-haiku-5-5 on 2026-12-11. So: send temperature only when the caller asks for one, and use
    // `tool_choice: auto` with an explicit instruction. A text answer instead of a tool call is still handled
    // below and fails schema validation upstream, which triggers the repair/fallback path.
    return {
      model: this.model,
      max_tokens: req.maxOutputTokens ?? 4096,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      system: `${req.system}\n\nAnswer only by calling the \`${req.schemaName}\` tool exactly once.`,
      messages: req.messages,
      tools: [tool],
      tool_choice: { type: "auto" },
      ...(stream ? { stream: true } : {}),
    };
  }

  async complete(req: LlmRequest): Promise<LlmRawResponse> {
    const json = (await postJson(
      this.id,
      `${this.baseUrl}/v1/messages`,
      this.headers(),
      this.body(req, false),
      req.timeoutMs ?? 60_000,
      this.fetchImpl,
      req.signal,
    )) as AnthropicResponse;
    const block =
      json.content?.find((c) => c.type === "tool_use") ?? json.content?.find((c) => c.type === "text");
    if (!block) throw new LlmProviderError(this.id, "response had no content", true);
    const text = block.type === "tool_use" ? JSON.stringify(block.input ?? null) : (block.text ?? "");
    return {
      text,
      provider: this.id,
      model: json.model ?? this.model,
      usage: { inputTokens: json.usage?.input_tokens ?? 0, outputTokens: json.usage?.output_tokens ?? 0 },
    };
  }

  /**
   * Same request and result as complete(), over the streaming API: the tool input arrives as `input_json_delta`
   * pieces, which are forwarded to `onText` as they come. The returned text is the full tool input, so the
   * caller validates exactly what it would have validated without streaming.
   */
  async stream(req: LlmRequest, { onText }: LlmStreamHandlers): Promise<LlmRawResponse> {
    const { res, cleanup, timedOut } = await postStream(
      this.id,
      `${this.baseUrl}/v1/messages`,
      this.headers(),
      this.body(req, true),
      req.timeoutMs ?? 60_000,
      this.fetchImpl,
      req.signal,
    );
    let model = this.model;
    let inputTokens = 0;
    let outputTokens = 0;
    let stopped = false;
    const blocks = new Map<number, { type: string; text: string }>();
    try {
      for await (const ev of readSse(res.body!)) {
        if (!ev.data) continue;
        let msg: StreamEvent;
        try {
          msg = JSON.parse(ev.data) as StreamEvent;
        } catch {
          continue; // a malformed or unknown frame must not kill a good answer
        }
        switch (msg.type) {
          case "message_start":
            model = msg.message?.model ?? model;
            inputTokens = msg.message?.usage?.input_tokens ?? inputTokens;
            outputTokens = msg.message?.usage?.output_tokens ?? outputTokens;
            break;
          case "content_block_start":
            blocks.set(msg.index ?? blocks.size, { type: msg.content_block?.type ?? "", text: "" });
            break;
          case "content_block_delta": {
            const block = blocks.get(msg.index ?? -1);
            if (!block) break;
            const piece =
              msg.delta?.type === "input_json_delta"
                ? (msg.delta.partial_json ?? "")
                : msg.delta?.type === "text_delta"
                  ? (msg.delta.text ?? "")
                  : "";
            if (piece) {
              block.text += piece;
              onText(piece);
            }
            break;
          }
          case "message_delta":
            outputTokens = msg.usage?.output_tokens ?? outputTokens;
            break;
          case "error": {
            const kind = msg.error?.type ?? "unknown";
            // overloaded_error and api_error are transient; the rest (invalid_request_error, …) are not.
            throw new LlmProviderError(
              this.id,
              `stream error: ${kind}`,
              kind === "overloaded_error" || kind === "api_error",
            );
          }
          case "message_stop":
            stopped = true;
            break;
          default:
            break; // ping, content_block_stop
        }
      }
      // A connection cut mid-answer must not look like a short answer.
      if (!stopped) throw new LlmProviderError(this.id, "stream ended before the answer was complete", true);
    } catch (err) {
      if (err instanceof LlmProviderError || err instanceof LlmAbortedError) throw err;
      if (req.signal?.aborted) throw new LlmAbortedError(this.id);
      throw new LlmProviderError(
        this.id,
        timedOut() ? `timed out after ${req.timeoutMs ?? 60_000}ms` : "stream interrupted",
        true,
      );
    } finally {
      cleanup();
    }
    const ordered = [...blocks.entries()].sort((a, b) => a[0] - b[0]).map(([, b]) => b);
    const block = ordered.find((b) => b.type === "tool_use") ?? ordered.find((b) => b.type === "text");
    if (!block) throw new LlmProviderError(this.id, "response had no content", true);
    // A tool call with no arguments streams no JSON pieces at all: its input is the empty object.
    const text = block.type === "tool_use" && block.text === "" ? "{}" : block.text;
    return { text, provider: this.id, model, usage: { inputTokens, outputTokens } };
  }
}
