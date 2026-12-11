import { KNOWLEDGE_DIMENSIONS, localEmbedding } from "@atlas/domain";

/**
 * Embedding providers (ADR-0016). All produce 512-dimension vectors so they share one pgvector column; each chunk
 * records the model that embedded it and retrieval only compares vectors of the same model.
 */
export interface EmbeddingProvider {
  readonly id: "local" | "openai" | "gemini";
  readonly model: string;
  readonly live: boolean;
  embed(texts: string[]): Promise<number[][]>;
  /**
   * Same as `embed`, plus the input tokens the provider reports for billing, or null when it reports none.
   * Optional so simple providers and test doubles need not implement it; callers fall back to `embed`.
   */
  embedWithUsage?(texts: string[]): Promise<EmbeddingResult>;
}

export type EmbeddingResult = { vectors: number[][]; inputTokens: number | null };

export class EmbeddingError extends Error {}

export class LocalHashEmbeddings implements EmbeddingProvider {
  readonly id = "local" as const;
  readonly model = "atlas-hash-v1";
  readonly live = false;
  async embed(texts: string[]) {
    return texts.map((t) => localEmbedding(t, KNOWLEDGE_DIMENSIONS));
  }
}

export class OpenAiEmbeddings implements EmbeddingProvider {
  readonly id = "openai" as const;
  readonly live = true;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly baseUrl = "https://api.openai.com",
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}
  async embed(texts: string[]) {
    return (await this.embedWithUsage(texts)).vectors;
  }
  async embedWithUsage(texts: string[]): Promise<EmbeddingResult> {
    const res = await this.fetchImpl(`${this.baseUrl}/v1/embeddings`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ model: this.model, input: texts, dimensions: KNOWLEDGE_DIMENSIONS }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new EmbeddingError(`OpenAI embeddings failed: HTTP ${res.status}`);
    const body = (await res.json()) as {
      data?: { embedding: number[]; index: number }[];
      usage?: { prompt_tokens?: number; total_tokens?: number };
    };
    const data = [...(body.data ?? [])].sort((a, b) => a.index - b.index).map((d) => d.embedding);
    if (data.length !== texts.length || data.some((v) => v.length !== KNOWLEDGE_DIMENSIONS))
      throw new EmbeddingError("OpenAI embeddings returned an unexpected shape");
    const tokens = body.usage?.prompt_tokens ?? body.usage?.total_tokens;
    return { vectors: data, inputTokens: typeof tokens === "number" ? tokens : null };
  }
}

export class GeminiEmbeddings implements EmbeddingProvider {
  readonly id = "gemini" as const;
  readonly live = true;
  constructor(
    private readonly apiKey: string,
    readonly model: string,
    private readonly baseUrl = "https://generativelanguage.googleapis.com",
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}
  async embed(texts: string[]) {
    return (await this.embedWithUsage(texts)).vectors;
  }
  async embedWithUsage(texts: string[]): Promise<EmbeddingResult> {
    const res = await this.fetchImpl(`${this.baseUrl}/v1beta/models/${this.model}:batchEmbedContents`, {
      method: "POST",
      headers: { "x-goog-api-key": this.apiKey, "content-type": "application/json" },
      body: JSON.stringify({
        requests: texts.map((text) => ({
          model: `models/${this.model}`,
          content: { parts: [{ text }] },
          outputDimensionality: KNOWLEDGE_DIMENSIONS,
        })),
      }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new EmbeddingError(`Gemini embeddings failed: HTTP ${res.status}`);
    const body = (await res.json()) as { embeddings?: { values: number[] }[] };
    const data = (body.embeddings ?? []).map((e) => e.values);
    if (data.length !== texts.length || data.some((v) => v.length !== KNOWLEDGE_DIMENSIONS))
      throw new EmbeddingError("Gemini embeddings returned an unexpected shape");
    // batchEmbedContents reports no token usage, so the request is counted but not priced.
    return { vectors: data, inputTokens: null };
  }
}

export type EmbeddingStatus = {
  provider: string;
  model: string;
  live: boolean;
  configured: boolean;
  reason?: string;
};

/** ATLAS_EMBEDDINGS = local (default) | openai | gemini. A hosted provider without a key is reported, not faked. */
export function embeddingsFromEnv(env: NodeJS.ProcessEnv = process.env): {
  provider: EmbeddingProvider | null;
  status: EmbeddingStatus;
} {
  const choice = (env.ATLAS_EMBEDDINGS ?? "local").toLowerCase();
  if (choice === "openai") {
    const model = env.OPENAI_EMBEDDING_MODEL ?? "text-embedding-3-small";
    if (!env.OPENAI_API_KEY)
      return {
        provider: null,
        status: { provider: "openai", model, live: true, configured: false, reason: "missing_api_key" },
      };
    return {
      provider: new OpenAiEmbeddings(env.OPENAI_API_KEY, model, env.OPENAI_BASE_URL),
      status: { provider: "openai", model, live: true, configured: true },
    };
  }
  if (choice === "gemini") {
    const model = env.GEMINI_EMBEDDING_MODEL ?? "gemini-embedding-001";
    if (!env.GEMINI_API_KEY)
      return {
        provider: null,
        status: { provider: "gemini", model, live: true, configured: false, reason: "missing_api_key" },
      };
    return {
      provider: new GeminiEmbeddings(env.GEMINI_API_KEY, model, env.GEMINI_BASE_URL),
      status: { provider: "gemini", model, live: true, configured: true },
    };
  }
  const local = new LocalHashEmbeddings();
  return {
    provider: local,
    status: { provider: "local", model: local.model, live: false, configured: true },
  };
}
