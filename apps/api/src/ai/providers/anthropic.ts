import { LlmProviderError, type LlmProvider, type LlmRawResponse, type LlmRequest } from "../types";
import { postJson } from "./http";

type AnthropicResponse = {
  model?: string;
  content?: { type: string; text?: string; input?: unknown; name?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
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

  async complete(req: LlmRequest): Promise<LlmRawResponse> {
    const tool = { name: req.schemaName, description: "Return the result.", input_schema: req.jsonSchema };
    // Current Claude models reject `temperature` ("deprecated for this model") and some reject a forced
    // `tool_choice` ("type tool and any are not supported"), verified against claude-sonnet-5-5 and
    // claude-haiku-5-5 on 2026-12-11. So: send temperature only when the caller asks for one, and use
    // `tool_choice: auto` with an explicit instruction. A text answer instead of a tool call is still handled
    // below and fails schema validation upstream, which triggers the repair/fallback path.
    const body = {
      model: this.model,
      max_tokens: req.maxOutputTokens ?? 4096,
      ...(req.temperature !== undefined ? { temperature: req.temperature } : {}),
      system: `${req.system}\n\nAnswer only by calling the \`${req.schemaName}\` tool exactly once.`,
      messages: req.messages,
      tools: [tool],
      tool_choice: { type: "auto" },
    };
    const json = (await postJson(
      this.id,
      `${this.baseUrl}/v1/messages`,
      { "x-api-key": this.apiKey, "anthropic-version": "2023-06-01" },
      body,
      req.timeoutMs ?? 60_000,
      this.fetchImpl,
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
}
