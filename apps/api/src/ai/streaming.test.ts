import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { runAgent } from "./agents";
import { loadAiConfig } from "./config";
import { AnthropicProvider } from "./providers/anthropic";
import { FixtureProvider } from "./providers/fixture";
import { ProviderRegistry } from "./registry";
import { generateStructured } from "./structured";
import { ReplyStreamExtractor } from "./reply-stream";
import { LlmAbortedError, LlmProviderError, type LlmRequest } from "./types";

const req: LlmRequest = {
  system: "SYSTEM",
  messages: [{ role: "user", content: "hello" }],
  jsonSchema: { type: "object", properties: { reply: { type: "string" } }, required: ["reply"] },
  schemaName: "result",
  timeoutMs: 2000,
};

const frame = (type: string, payload: object) =>
  `event: ${type}\ndata: ${JSON.stringify({ type, ...payload })}\n\n`;

/** An Anthropic streaming body for a forced tool call whose input JSON arrives in `pieces`. */
function toolStream(pieces: string[], opts: { stop?: boolean; extra?: string } = {}) {
  return [
    frame("message_start", { message: { model: "claude-x", usage: { input_tokens: 11, output_tokens: 1 } } }),
    frame("ping", {}),
    frame("content_block_start", { index: 0, content_block: { type: "tool_use", name: "result" } }),
    ...pieces.map((p) =>
      frame("content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json: p } }),
    ),
    frame("content_block_stop", { index: 0 }),
    frame("message_delta", { delta: { stop_reason: "tool_use" }, usage: { output_tokens: 42 } }),
    opts.extra ?? "",
    opts.stop === false ? "" : frame("message_stop", {}),
  ].join("");
}

function sseFetch(body: string, status = 200, chunkSize = 17) {
  return vi.fn(async (_url: string, init: RequestInit) => {
    const bytes = new TextEncoder().encode(body);
    let i = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (init.signal?.aborted)
          return controller.error(Object.assign(new Error("aborted"), { name: "AbortError" }));
        if (i >= bytes.length) return controller.close();
        controller.enqueue(bytes.slice(i, (i += chunkSize)));
      },
    });
    return new Response(status === 200 ? stream : "{}", {
      status,
      headers: { "content-type": status === 200 ? "text/event-stream" : "application/json" },
    });
  }) as unknown as typeof fetch & { mock: { calls: [string, RequestInit][] } };
}

describe("Anthropic streaming", () => {
  it("sends stream:true and forwards the tool input pieces in order", async () => {
    const f = sseFetch(toolStream(['{"rep', 'ly":"Hel', 'lo"}']));
    const got: string[] = [];
    const res = await new AnthropicProvider("k", "claude-x", undefined, f).stream(req, {
      onText: (t) => got.push(t),
    });
    expect(JSON.parse(f.mock.calls[0]![1].body as string)).toMatchObject({ stream: true, model: "claude-x" });
    expect(got).toEqual(['{"rep', 'ly":"Hel', 'lo"}']);
    expect(res).toEqual({
      text: '{"reply":"Hello"}',
      provider: "anthropic",
      model: "claude-x",
      usage: { inputTokens: 11, outputTokens: 42 },
    });
  });

  it("feeds the reply extractor so the reply can be shown while the rest is still being written", async () => {
    const f = sseFetch(toolStream(['{"reply":"Thanks, ', "I understood.", '","updates":[],"questions":[]}']));
    const x = new ReplyStreamExtractor();
    const shown: string[] = [];
    await new AnthropicProvider("k", "claude-x", undefined, f).stream(req, {
      onText: (t) => {
        const p = x.push(t);
        if (p) shown.push(p);
      },
    });
    expect(shown.join("")).toBe("Thanks, I understood.");
    expect(shown.length).toBeGreaterThan(1);
  });

  it("returns exactly the text complete() would have validated", async () => {
    const f = sseFetch(toolStream(['{"reply":"a"', ',"updates":[]}']));
    const res = await new AnthropicProvider("k", "m", undefined, f).stream(req, { onText: () => {} });
    expect(JSON.parse(res.text)).toEqual({ reply: "a", updates: [] });
  });

  it("treats a tool call with no arguments as the empty object", async () => {
    const f = sseFetch(toolStream([]));
    const res = await new AnthropicProvider("k", "m", undefined, f).stream(req, { onText: () => {} });
    expect(res.text).toBe("{}");
  });

  it("uses a text answer when the model did not call the tool", async () => {
    const body = [
      frame("message_start", { message: { model: "m", usage: { input_tokens: 1 } } }),
      frame("content_block_start", { index: 0, content_block: { type: "text" } }),
      frame("content_block_delta", { index: 0, delta: { type: "text_delta", text: '{"reply":"x"}' } }),
      frame("message_stop", {}),
    ].join("");
    const res = await new AnthropicProvider("k", "m", undefined, sseFetch(body)).stream(req, {
      onText: () => {},
    });
    expect(res.text).toBe('{"reply":"x"}');
  });

  it("survives malformed frames and unknown events", async () => {
    const f = sseFetch(toolStream(['{"reply":"ok"}'], { extra: "event: weird\ndata: {not json\n\n" }));
    const res = await new AnthropicProvider("k", "m", undefined, f).stream(req, { onText: () => {} });
    expect(res.text).toBe('{"reply":"ok"}');
  });

  it("maps an overloaded stream error to a retryable provider error and a bad request to a final one", async () => {
    const overloaded = frame("error", { error: { type: "overloaded_error", message: "x" } });
    await expect(
      new AnthropicProvider("k", "m", undefined, sseFetch(overloaded)).stream(req, { onText: () => {} }),
    ).rejects.toMatchObject({ name: "LlmProviderError", retryable: true });
    const bad = frame("error", { error: { type: "invalid_request_error", message: "x" } });
    await expect(
      new AnthropicProvider("k", "m", undefined, sseFetch(bad)).stream(req, { onText: () => {} }),
    ).rejects.toMatchObject({ name: "LlmProviderError", retryable: false });
  });

  it("does not mistake a connection cut mid-answer for a short answer", async () => {
    const f = sseFetch(toolStream(['{"reply":"cut'], { stop: false }));
    await expect(
      new AnthropicProvider("k", "m", undefined, f).stream(req, { onText: () => {} }),
    ).rejects.toMatchObject({ name: "LlmProviderError", retryable: true });
  });

  it("maps an HTTP error to a provider error without reading a body", async () => {
    await expect(
      new AnthropicProvider("k", "m", undefined, sseFetch("", 529)).stream(req, { onText: () => {} }),
    ).rejects.toMatchObject({ name: "LlmProviderError", status: 529, retryable: true });
  });

  it("throws LlmAbortedError (not a provider error) when the caller aborts mid-stream", async () => {
    const ac = new AbortController();
    const f = sseFetch(toolStream(['{"reply":"one', " two ", 'three"}']), 200, 9);
    const p = new AnthropicProvider("k", "m", undefined, f).stream(
      { ...req, signal: ac.signal },
      { onText: () => ac.abort() },
    );
    await expect(p).rejects.toBeInstanceOf(LlmAbortedError);
  });

  it("throws LlmAbortedError without calling the network when already aborted", async () => {
    const ac = new AbortController();
    ac.abort();
    const f = sseFetch("");
    await expect(
      new AnthropicProvider("k", "m", undefined, f).stream(
        { ...req, signal: ac.signal },
        { onText: () => {} },
      ),
    ).rejects.toBeInstanceOf(LlmAbortedError);
    expect(f).not.toHaveBeenCalled();
  });
});

const schema = z.object({ reply: z.string().min(1), n: z.number() });

describe("streaming through structured generation", () => {
  it("streams the first attempt, validates the complete text, and returns the validated data", async () => {
    const fx = new FixtureProvider().enqueue({ reply: "hello world", n: 3 });
    const chunks: string[] = [];
    const out = await generateStructured(
      fx,
      { system: "s", messages: [{ role: "user", content: "u" }], schema, schemaName: "r" },
      { onText: (c) => chunks.push(c) },
    );
    expect(out.data).toEqual({ reply: "hello world", n: 3 });
    expect(chunks.join("")).toBe('{"reply":"hello world","n":3}');
    expect(chunks.length).toBeGreaterThan(1);
  });

  it("never lets streamed text bypass validation: invalid output is repaired, and the repair is not streamed", async () => {
    const fx = new FixtureProvider().enqueue({ reply: "", n: "x" }, { reply: "fixed", n: 1 });
    const chunks: string[] = [];
    const out = await generateStructured(
      fx,
      { system: "s", messages: [{ role: "user", content: "u" }], schema, schemaName: "r" },
      { onText: (c) => chunks.push(c) },
    );
    expect(out.data).toEqual({ reply: "fixed", n: 1 });
    expect(out.attempts).toBe(2);
    expect(chunks.join("")).toBe('{"reply":"","n":"x"}'); // only the first attempt was shown
  });

  it("falls back to complete() for providers without streaming", async () => {
    const onlyComplete = {
      id: "openai" as const,
      model: "m",
      complete: vi.fn(async () => ({
        text: '{"reply":"hi","n":1}',
        provider: "openai" as const,
        model: "m",
        usage: { inputTokens: 1, outputTokens: 1 },
      })),
    };
    const chunks: string[] = [];
    const out = await generateStructured(
      onlyComplete,
      { system: "s", messages: [{ role: "user", content: "u" }], schema, schemaName: "r" },
      { onText: (c) => chunks.push(c) },
    );
    expect(out.data.reply).toBe("hi");
    expect(chunks).toEqual([]);
    expect(onlyComplete.complete).toHaveBeenCalledTimes(1);
  });

  it("does not fall back to another provider when the user cancelled", async () => {
    const answer = (id: "anthropic" | "openai") => ({
      id,
      model: "m",
      complete: vi.fn(async (r: LlmRequest) => {
        if (r.signal?.aborted) throw new LlmAbortedError(id);
        return {
          text: '{"reply":"x","n":1}',
          provider: id,
          model: "m",
          usage: { inputTokens: 1, outputTokens: 1 },
        };
      }),
    });
    const first = answer("anthropic");
    const second = answer("openai");
    const registry = new ProviderRegistry(loadAiConfig({}), [first, second]);
    const ac = new AbortController();
    ac.abort();
    await expect(
      runAgent(registry, "analyst", {
        system: "s",
        messages: [{ role: "user", content: "u" }],
        schema,
        schemaName: "r",
        signal: ac.signal,
      }),
    ).rejects.toBeInstanceOf(LlmAbortedError);
    expect(second.complete).not.toHaveBeenCalled();
  });

  it("surfaces ordinary provider failures as before", async () => {
    const fx = new FixtureProvider().enqueue(new LlmProviderError("fixture", "boom", false));
    await expect(
      generateStructured(
        fx,
        { system: "s", messages: [{ role: "user", content: "u" }], schema, schemaName: "r" },
        { onText: () => {} },
      ),
    ).rejects.toBeInstanceOf(LlmProviderError);
  });
});
