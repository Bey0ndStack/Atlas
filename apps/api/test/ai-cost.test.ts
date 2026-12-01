import { readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { INestApplication } from "@nestjs/common";
import { and, eq, like, or } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { usageEvents } from "@atlas/db";
import { aiPriceTableSchema, KNOWLEDGE_DIMENSIONS, type AiPriceTable } from "@atlas/domain";
import { loadAiConfig } from "../src/ai/config";
import { FixtureProvider } from "../src/ai/providers/fixture";
import { ProviderRegistry } from "../src/ai/registry";
import { AI_COST, pricingFromEnv } from "../src/ai/usage.service";
import { OpenAiEmbeddings } from "../src/knowledge/embeddings";
import { KnowledgeService } from "../src/knowledge/knowledge.service";
import { createApp, fixtureFetcher, ORIGIN, seedUserWithSession, testDb } from "./helpers";

/**
 * AI cost accounting (AI-04, ADR-0019). Costs come only from an operator-supplied, dated price table; without a
 * price in effect a call is recorded as unpriced. The prices below are test values, not any provider's prices.
 */
const TEST_PRICES: AiPriceTable = aiPriceTableSchema.parse({
  currency: "USD",
  prices: [
    {
      provider: "fixture",
      model: "fixture-1",
      inputUsdPerMillionTokens: 3,
      outputUsdPerMillionTokens: 15,
      effectiveFrom: "2026-01-01",
      source: "https://example.test/pricing",
    },
    {
      provider: "openai",
      model: "text-embedding-3-small",
      kind: "embedding",
      inputUsdPerMillionTokens: 0.5,
      effectiveFrom: "2026-01-01",
      source: "https://example.test/pricing",
    },
  ],
});
const ANALYST = (
  JSON.parse(
    readFileSync(path.join(__dirname, "../../web/tests/e2e/fixtures/analyst.json"), "utf8"),
  ) as object[]
)[0]!;

const embedFetch: typeof fetch = async (_u, init) => {
  const body = JSON.parse(String(init!.body)) as { input: string[] };
  return new Response(
    JSON.stringify({
      data: body.input.map((_t, index) => ({ index, embedding: Array(KNOWLEDGE_DIMENSIONS).fill(0.01) })),
      usage: { prompt_tokens: 100 },
    }),
    { status: 200 },
  );
};

type Seed = Awaited<ReturnType<typeof seedUserWithSession>>;
type App = { app: INestApplication; close: () => Promise<void> };
const fixture = new FixtureProvider();
let priced: App;
let unpriced: App;
beforeAll(async () => {
  const registry = new ProviderRegistry(loadAiConfig({}), [fixture]);
  priced = await createApp({
    registry,
    pricing: TEST_PRICES,
    fetcher: fixtureFetcher(),
    embeddings: new OpenAiEmbeddings(
      "test-key-not-real",
      "text-embedding-3-small",
      "http://embeddings.test",
      embedFetch,
    ),
  });
  unpriced = await createApp({ registry });
});
afterAll(async () => {
  await priced.close();
  await unpriced.close();
});

const turn = (a: App, s: Seed) =>
  request(a.app.getHttpServer())
    .post(`/api/v1/orgs/${s.org.slug}/projects/${s.project.slug}/requirements/messages`)
    .set("Cookie", s.cookie)
    .set("Origin", ORIGIN)
    .send({ content: "An online shop on AWS for about 50,000 users, highly available, using containers." });
async function metrics(s: Seed) {
  const { db, pool } = testDb();
  const rows = await db
    .select()
    .from(usageEvents)
    .where(
      and(
        eq(usageEvents.organizationId, s.org.id),
        or(like(usageEvents.metric, "ai.%"), like(usageEvents.metric, "embeddings.%")),
      ),
    );
  await pool.end();
  const out: Record<string, number> = {};
  for (const r of rows) out[r.metric] = (out[r.metric] ?? 0) + r.quantity;
  return out;
}

describe("AI cost per call (AI-04)", () => {
  it("records the cost of a model call from the price in effect, in micro-dollars", async () => {
    const s = await seedUserWithSession("Cost Priced");
    fixture.enqueue(ANALYST);
    await turn(priced, s).expect(201);
    const m = await metrics(s);
    // The fixture reports 10 input and 20 output tokens: 10 × 3 + 20 × 15 = 330 micro-dollars.
    expect(m["ai.calls"]).toBe(1);
    expect(m[AI_COST]).toBe(330);
    expect(m[`${AI_COST}.fixture`]).toBe(330);
    expect(m["ai.unpriced.chat.fixture"]).toBeUndefined();
  });

  it("records an unpriced call, not an estimate, when no price table is configured", async () => {
    const s = await seedUserWithSession("Cost Unpriced");
    fixture.enqueue(ANALYST);
    await turn(unpriced, s).expect(201);
    const m = await metrics(s);
    expect(m["ai.calls"]).toBe(1);
    expect(m[AI_COST]).toBeUndefined();
    expect(m["ai.unpriced.chat.fixture"]).toBe(1);
  });

  it("prices hosted embeddings from the provider's reported tokens", async () => {
    const s = await seedUserWithSession("Cost Embeddings");
    await request(priced.app.getHttpServer())
      .post(`/api/v1/orgs/${s.org.slug}/knowledge/sources`)
      .set("Cookie", s.cookie)
      .set("Origin", ORIGIN)
      .send({
        name: "Runbook",
        content: "# Runbook\n\nRotate the gateway credentials every quarter and log it.",
      })
      .expect(201);
    await priced.app.get(KnowledgeService).runUntilIdle();
    const m = await metrics(s);
    const calls = m["embeddings.calls.openai"]!;
    expect(calls).toBeGreaterThanOrEqual(1);
    expect(m["embeddings.tokens.openai"]).toBe(100 * calls);
    // 100 reported tokens per call × 0.5 micro-dollars per token = 50 micro-dollars per call.
    expect(m[AI_COST]).toBe(50 * calls);
    expect(m["ai.cost.microusd.openai"]).toBe(50 * calls);
  });

  it("reports whether pricing is configured without exposing prices", async () => {
    const s = await seedUserWithSession("Cost Status");
    const a = await request(priced.app.getHttpServer())
      .get("/api/v1/ai/providers")
      .set("Cookie", s.cookie)
      .expect(200);
    expect(a.body.pricing).toEqual({ configured: true, currency: "USD", entries: 2 });
    expect(JSON.stringify(a.body)).not.toContain("UsdPerMillion");
    const b = await request(unpriced.app.getHttpServer())
      .get("/api/v1/ai/providers")
      .set("Cookie", s.cookie)
      .expect(200);
    expect(b.body.pricing).toEqual({ configured: false, currency: "USD", entries: 0 });
  });
});

describe("price table loading (ADR-0019)", () => {
  const file = (name: string, body: unknown) => {
    const p = path.join(os.tmpdir(), `atlas-pricing-${process.pid}-${name}.json`);
    writeFileSync(p, JSON.stringify(body));
    return p;
  };
  it("is optional, validates the file and refuses an invalid one at startup", () => {
    expect(pricingFromEnv({})).toBeNull();
    expect(pricingFromEnv({ ATLAS_AI_PRICING_FILE: file("ok", TEST_PRICES) })!.prices).toHaveLength(2);
    expect(() =>
      pricingFromEnv({
        ATLAS_AI_PRICING_FILE: file("bad", { currency: "USD", prices: [{ provider: "x" }] }),
      }),
    ).toThrow(/ATLAS_AI_PRICING_FILE is invalid/);
  });
});
