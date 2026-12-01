import { describe, expect, it } from "vitest";
import { KNOWLEDGE_DIMENSIONS } from "@atlas/domain";
import { GeminiEmbeddings, LocalHashEmbeddings, OpenAiEmbeddings } from "./embeddings";

/** Usage reporting of the embedding adapters (#116). HTTP is an in-process stand-in: no key, no network. */
const vec = () => Array(KNOWLEDGE_DIMENSIONS).fill(0.5);
const respond =
  (body: unknown): typeof fetch =>
  async () =>
    new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("embedding adapters report usage", () => {
  it("OpenAI: input tokens come from usage.prompt_tokens, null when absent", async () => {
    const withUsage = new OpenAiEmbeddings(
      "k",
      "m",
      "http://x",
      respond({
        data: [
          { index: 1, embedding: vec() },
          { index: 0, embedding: vec() },
        ],
        usage: { prompt_tokens: 12, total_tokens: 12 },
      }),
    );
    const r = await withUsage.embed(["a", "b"]);
    expect(r.vectors).toHaveLength(2);
    expect(r.inputTokens).toBe(12);
    const without = new OpenAiEmbeddings(
      "k",
      "m",
      "http://x",
      respond({ data: [{ index: 0, embedding: vec() }] }),
    );
    expect((await without.embed(["a"])).inputTokens).toBeNull();
  });

  it("Gemini: batchEmbedContents reports no tokens, so usage is characters only", async () => {
    const g = new GeminiEmbeddings("k", "m", "http://x", respond({ embeddings: [{ values: vec() }] }));
    expect(await g.embed(["a"])).toMatchObject({ inputTokens: null });
  });

  it("local: free and unreported", async () => {
    const l = new LocalHashEmbeddings();
    expect(l.live).toBe(false);
    expect((await l.embed(["a"])).inputTokens).toBeNull();
  });
});
