import { describe, expect, it, vi } from "vitest";
import { AnthropicProvider } from "./providers/anthropic";
import { GeminiProvider } from "./providers/gemini";
import { OpenAiCompatibleProvider } from "./providers/openai-compatible";
import { LlmProviderError, type LlmRequest } from "./types";

const req: LlmRequest = {
  system: "SYSTEM",
  messages: [{ role: "user", content: "hello" }],
  jsonSchema: { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] },
  schemaName: "result",
  timeoutMs: 1000,
};

function mockFetch(body: unknown, status = 200) {
  return vi.fn(
    async (_url: string, _init: RequestInit) => new Response(JSON.stringify(body), { status }),
  ) as unknown as typeof fetch & {
    mock: { calls: [string, RequestInit][] };
  };
}
const sent = (f: { mock: { calls: [string, RequestInit][] } }) => {
  const [url, init] = f.mock.calls[0]!;
  return { url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) };
};

describe("Anthropic adapter", () => {
  it("forces a tool call with the JSON schema and returns the tool input as JSON", async () => {
    const f = mockFetch({
      model: "m",
      content: [{ type: "tool_use", name: "result", input: { ok: true } }],
      usage: { input_tokens: 5, output_tokens: 7 },
    });
    const res = await new AnthropicProvider("k-secret", "claude-x", undefined, f).complete(req);
    const s = sent(f);
    expect(s.url).toBe("https://api.anthropic.com/v1/messages");
    expect(s.headers["x-api-key"]).toBe("k-secret");
    expect(s.headers["anthropic-version"]).toBe("2023-06-01");
    expect(s.body).toMatchObject({ model: "claude-x", tool_choice: { type: "auto" } });
    expect(s.body.system).toContain("SYSTEM");
    expect(s.body.system).toContain("calling the `result` tool");
    expect(s.body.tools[0].input_schema).toEqual(req.jsonSchema);
    expect(res).toEqual({
      text: '{"ok":true}',
      provider: "anthropic",
      model: "m",
      usage: { inputTokens: 5, outputTokens: 7 },
    });
  });

  it("does not send temperature unless the request sets one (current Claude models reject it)", async () => {
    const ok = {
      model: "m",
      content: [{ type: "tool_use", name: "result", input: { ok: true } }],
      usage: {},
    };
    const plain = mockFetch(ok);
    await new AnthropicProvider("k", "claude-sonnet-5-5", undefined, plain).complete(req);
    expect(sent(plain).body).not.toHaveProperty("temperature");
    const explicit = mockFetch(ok);
    await new AnthropicProvider("k", "claude-x", undefined, explicit).complete({ ...req, temperature: 0.5 });
    expect(sent(explicit).body.temperature).toBe(0.5);
  });
});

describe("OpenAI-compatible adapter (OpenAI, xAI Grok)", () => {
  it.each([
    ["openai", "https://api.openai.com"],
    ["xai", "https://api.x.ai"],
  ] as const)("%s sends system + messages with json_schema response format", async (id, base) => {
    const f = mockFetch({
      model: "m",
      choices: [{ message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 3, completion_tokens: 4 },
    });
    const res = await new OpenAiCompatibleProvider(id, "k", "model-x", base, f).complete(req);
    const s = sent(f);
    expect(s.url).toBe(`${base}/v1/chat/completions`);
    expect(s.headers.authorization).toBe("Bearer k");
    expect(s.body.messages[0]).toEqual({ role: "system", content: "SYSTEM" });
    expect(s.body.response_format).toEqual({
      type: "json_schema",
      json_schema: { name: "result", schema: req.jsonSchema, strict: false },
    });
    expect(res.provider).toBe(id);
    expect(res.usage).toEqual({ inputTokens: 3, outputTokens: 4 });
  });
});

describe("Gemini adapter", () => {
  it("uses generateContent with JSON response type and maps roles", async () => {
    const f = mockFetch({
      modelVersion: "g",
      candidates: [{ content: { parts: [{ text: '{"ok":' }, { text: "true}" }] } }],
      usageMetadata: { promptTokenCount: 2, candidatesTokenCount: 3 },
    });
    const res = await new GeminiProvider("k", "gemini-x", undefined, f).complete({
      ...req,
      messages: [...req.messages, { role: "assistant", content: "a" }],
    });
    const s = sent(f);
    expect(s.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-x:generateContent");
    expect(s.headers["x-goog-api-key"]).toBe("k");
    expect(s.body.systemInstruction).toEqual({ parts: [{ text: "SYSTEM" }] });
    expect(s.body.contents.map((c: { role: string }) => c.role)).toEqual(["user", "model"]);
    expect(s.body.generationConfig).toMatchObject({
      responseMimeType: "application/json",
      responseJsonSchema: req.jsonSchema,
    });
    expect(res.text).toBe('{"ok":true}');
  });
});

describe("error mapping", () => {
  it.each([
    [429, true],
    [500, true],
    [503, true],
    [400, false],
    [401, false],
  ])("HTTP %i → retryable=%s, no response body in the message", async (status, retryable) => {
    const f = mockFetch({ error: "secret echo of user input" }, status);
    const err = await new AnthropicProvider("k", "m", undefined, f).complete(req).catch((e) => e);
    expect(err).toBeInstanceOf(LlmProviderError);
    expect(err.retryable).toBe(retryable);
    expect(err.message).not.toContain("secret echo");
  });

  it("times out", async () => {
    const hang = vi.fn(
      (_u: string, init: RequestInit) =>
        new Promise<Response>((_, rej) =>
          init.signal!.addEventListener("abort", () =>
            rej(Object.assign(new Error("aborted"), { name: "AbortError" })),
          ),
        ),
    ) as unknown as typeof fetch;
    const err = await new OpenAiCompatibleProvider("openai", "k", "m", "https://x", hang)
      .complete({ ...req, timeoutMs: 20 })
      .catch((e) => e);
    expect(err).toMatchObject({ retryable: true });
    expect(err.message).toMatch(/timed out/);
  });
});
