import {
  LlmProviderError,
  type LlmProvider,
  type LlmRawResponse,
  type LlmRequest,
  type ProviderId,
} from "../types";
import { postJson } from "./http";

type ChatCompletion = {
  model?: string;
  choices?: { message?: { content?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
};

/**
 * OpenAI Chat Completions with JSON Schema structured output. xAI Grok exposes the same API shape, so the
 * same adapter serves both (different base URL, key and model).
 */
export class OpenAiCompatibleProvider implements LlmProvider {
  constructor(
    readonly id: Extract<ProviderId, "openai" | "xai">,
    private readonly apiKey: string,
    readonly model: string,
    private readonly baseUrl: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async complete(req: LlmRequest): Promise<LlmRawResponse> {
    const body = {
      model: this.model,
      temperature: req.temperature ?? 0.2,
      max_tokens: req.maxOutputTokens ?? 4096,
      messages: [{ role: "system", content: req.system }, ...req.messages],
      response_format: {
        type: "json_schema",
        json_schema: { name: req.schemaName, schema: req.jsonSchema, strict: false },
      },
    };
    const json = (await postJson(
      this.id,
      `${this.baseUrl}/v1/chat/completions`,
      { authorization: `Bearer ${this.apiKey}` },
      body,
      req.timeoutMs ?? 60_000,
      this.fetchImpl,
      req.signal,
    )) as ChatCompletion;
    const text = json.choices?.[0]?.message?.content;
    if (typeof text !== "string")
      throw new LlmProviderError(this.id, "response had no message content", true);
    return {
      text,
      provider: this.id,
      model: json.model ?? this.model,
      usage: {
        inputTokens: json.usage?.prompt_tokens ?? 0,
        outputTokens: json.usage?.completion_tokens ?? 0,
      },
    };
  }
}
