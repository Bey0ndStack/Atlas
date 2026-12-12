import { LlmProviderError, type LlmProvider, type LlmRawResponse, type LlmRequest } from "../types";
import { postJson } from "./http";

type GeminiResponse = {
  modelVersion?: string;
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
};

/** Google Gemini generateContent with JSON response type and response schema. */
export class GeminiProvider implements LlmProvider {
  readonly id = "gemini" as const;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly baseUrl = "https://generativelanguage.googleapis.com",
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async complete(req: LlmRequest): Promise<LlmRawResponse> {
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: req.messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        temperature: req.temperature ?? 0.2,
        maxOutputTokens: req.maxOutputTokens ?? 4096,
        responseMimeType: "application/json",
        responseJsonSchema: req.jsonSchema,
      },
    };
    const json = (await postJson(
      this.id,
      `${this.baseUrl}/v1beta/models/${encodeURIComponent(this.model)}:generateContent`,
      { "x-goog-api-key": this.apiKey },
      body,
      req.timeoutMs ?? 60_000,
      this.fetchImpl,
      req.signal,
    )) as GeminiResponse;
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
    if (!text) throw new LlmProviderError(this.id, "response had no candidate text", true);
    return {
      text,
      provider: this.id,
      model: json.modelVersion ?? this.model,
      usage: {
        inputTokens: json.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: json.usageMetadata?.candidatesTokenCount ?? 0,
      },
    };
  }
}
