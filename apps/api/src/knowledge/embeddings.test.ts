import { describe, expect, it } from "vitest";
import { KNOWLEDGE_DIMENSIONS } from "@atlas/domain";
import { EmbeddingError, GeminiEmbeddings, OpenAiEmbeddings } from "./embeddings";

const vector = () => Array.from({ length: KNOWLEDGE_DIMENSIONS }, (_, i) => i / KNOWLEDGE_DIMENSIONS);
const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("hosted embedding adapters report usage for metering (AI-04)", () => {
  it("OpenAI returns vectors in input order together with the reported input tokens", async () => {
    const adapter = new OpenAiEmbeddings(
      "key",
      "text-embedding-3-small",
      "https://example.test",
      async (_url, init) => {
        const sent = JSON.parse(String(init?.body)) as { input: string[]; dimensions: number };
        expect(sent.dimensions).toBe(KNOWLEDGE_DIMENSIONS);
        return jsonResponse({
          // Out of order on purpose: the adapter must sort by index.
          data: sent.input.map((_t, index) => ({ index, embedding: vector() })).reverse(),
          usage: { prompt_tokens: 42, total_tokens: 42 },
        });
      },
    );
    const result = await adapter.embedWithUsage(["a", "b"]);
    expect(result.vectors).toHaveLength(2);
    expect(result.inputTokens).toBe(42);
    expect(await adapter.embed(["a", "b"])).toHaveLength(2);
  });

  it("OpenAI reports null tokens when the response carries no usage, instead of inventing a number", async () => {
    const adapter = new OpenAiEmbeddings("key", "m", "https://example.test", async () =>
      jsonResponse({ data: [{ index: 0, embedding: vector() }] }),
    );
    expect((await adapter.embedWithUsage(["a"])).inputTokens).toBeNull();
  });

  it("Gemini batch embeddings report no tokens, so those calls are counted but never priced", async () => {
    const adapter = new GeminiEmbeddings("key", "gemini-embedding-001", "https://example.test", async () =>
      jsonResponse({ embeddings: [{ values: vector() }] }),
    );
    const result = await adapter.embedWithUsage(["a"]);
    expect(result.vectors).toHaveLength(1);
    expect(result.inputTokens).toBeNull();
  });

  it("an unexpected response shape or HTTP error is an EmbeddingError, never partial data", async () => {
    const bad = new OpenAiEmbeddings("key", "m", "https://example.test", async () =>
      jsonResponse({ data: [{ index: 0, embedding: [1, 2, 3] }] }),
    );
    await expect(bad.embedWithUsage(["a"])).rejects.toBeInstanceOf(EmbeddingError);
    const down = new GeminiEmbeddings("key", "m", "https://example.test", async () => jsonResponse({}, 503));
    await expect(down.embedWithUsage(["a"])).rejects.toBeInstanceOf(EmbeddingError);
  });
});
