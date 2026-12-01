import type { INestApplication } from "@nestjs/common";
import { and, eq, like } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { knowledgeSources, usageEvents } from "@atlas/db";
import { KNOWLEDGE_DIMENSIONS, limitFor } from "@atlas/domain";
import { EMBEDDING_CHARACTERS } from "../src/ai/usage.service";
import { OpenAiEmbeddings } from "../src/knowledge/embeddings";
import { KnowledgeService } from "../src/knowledge/knowledge.service";
import { createApp, fixtureFetcher, ORIGIN, seedUserWithSession, testDb } from "./helpers";

/**
 * Hosted embedding metering (#116). The real OpenAI adapter runs against an in-process HTTP stand-in that returns
 * an OpenAI-shaped response (vectors + usage.prompt_tokens), so these tests cover the adapter's usage parsing and
 * the metering and allowance paths. They say nothing about live provider quality: no key, no network.
 */
const calls: { input: string[] }[] = [];
const fakeOpenAi: typeof fetch = async (_url, init) => {
  const body = JSON.parse(String(init!.body)) as { input: string[] };
  calls.push(body);
  return new Response(
    JSON.stringify({
      data: body.input.map((_t, index) => ({ index, embedding: Array(KNOWLEDGE_DIMENSIONS).fill(0.01) })),
      usage: { prompt_tokens: body.input.length * 7 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
};

let app: { app: INestApplication; close: () => Promise<void> };
let service: KnowledgeService;
beforeAll(async () => {
  app = await createApp({
    embeddings: new OpenAiEmbeddings(
      "test-key-not-real",
      "text-embedding-3-small",
      "http://embeddings.test",
      fakeOpenAi,
    ),
    fetcher: fixtureFetcher(),
  });
  service = app.app.get(KnowledgeService);
});
afterAll(async () => app.close());

type Seed = Awaited<ReturnType<typeof seedUserWithSession>>;
const base = (s: Seed) => `/api/v1/orgs/${s.org.slug}/knowledge`;
const http = () => request(app.app.getHttpServer());
const DOC =
  "# Payments runbook\n\nRotate the payment gateway credentials every quarter and record it in the ops log.";
const addDoc = (s: Seed, name = "Payments runbook", content = DOC) =>
  http()
    .post(`${base(s)}/sources`)
    .set("Cookie", s.cookie)
    .set("Origin", ORIGIN)
    .send({ name, content });
const search = (s: Seed, q: string) =>
  http()
    .get(`${base(s)}/search`)
    .query({ q })
    .set("Cookie", s.cookie);
async function usage(s: Seed) {
  const { db, pool } = testDb();
  const rows = await db
    .select()
    .from(usageEvents)
    .where(and(eq(usageEvents.organizationId, s.org.id), like(usageEvents.metric, "embeddings.%")));
  await pool.end();
  const sum = (m: string) => rows.filter((r) => r.metric === m).reduce((n, r) => n + r.quantity, 0);
  return {
    characters: sum(EMBEDDING_CHARACTERS),
    calls: sum("embeddings.calls.openai"),
    tokens: sum("embeddings.tokens.openai"),
  };
}
async function setUsed(s: Seed, characters: number) {
  const { db, pool } = testDb();
  await db
    .insert(usageEvents)
    .values({ organizationId: s.org.id, metric: EMBEDDING_CHARACTERS, quantity: characters });
  await pool.end();
}
async function source(s: Seed, name: string) {
  const { db, pool } = testDb();
  const [row] = await db
    .select()
    .from(knowledgeSources)
    .where(and(eq(knowledgeSources.organizationId, s.org.id), eq(knowledgeSources.name, name)));
  await pool.end();
  return row!;
}

describe("hosted embedding metering (#116)", () => {
  it("records characters, calls and reported tokens for ingestion and search, per organization", async () => {
    const s = await seedUserWithSession("Embed Meter");
    const other = await seedUserWithSession("Embed Other");
    await addDoc(s).expect(201);
    const before = calls.length;
    await service.runUntilIdle();
    expect(calls.length).toBeGreaterThan(before);
    const ingested = calls.slice(before).flatMap((c) => c.input);
    const afterIngest = await usage(s);
    expect(afterIngest.characters).toBe(ingested.reduce((n, t) => n + t.length, 0));
    expect(afterIngest.calls).toBe(calls.length - before);
    expect(afterIngest.tokens).toBe(ingested.length * 7);
    expect((await source(s, "Payments runbook")).status).toBe("ready");

    const q = "payment gateway credential rotation";
    await search(s, q).expect(200);
    const afterSearch = await usage(s);
    expect(afterSearch.characters).toBe(afterIngest.characters + q.length);
    expect(afterSearch.calls).toBe(afterIngest.calls + 1);
    expect(await usage(other)).toEqual({ characters: 0, calls: 0, tokens: 0 });
  });

  it("refuses a search before calling the provider when the monthly allowance would be exceeded", async () => {
    const s = await seedUserWithSession("Embed Search Limit");
    const limit = limitFor("community", "embeddingCharactersPerMonth")!;
    await setUsed(s, limit - 5);
    const before = calls.length;
    const res = await search(s, "a query longer than five characters").expect(402);
    expect(res.body.code).toBe("entitlement");
    expect(res.body.message).toMatch(/characters of hosted embeddings per month/);
    expect(calls.length).toBe(before);
    // A query that fits is still allowed, and another workspace is unaffected.
    await search(s, "abcd").expect(200);
    await search(
      await seedUserWithSession("Embed Search Other"),
      "a query longer than five characters",
    ).expect(200);
  });

  it("fails an ingestion that would exceed the allowance without calling the provider, and does not retry it", async () => {
    const s = await seedUserWithSession("Embed Ingest Limit");
    const limit = limitFor("community", "embeddingCharactersPerMonth")!;
    await setUsed(s, limit - 10);
    await addDoc(s, "Too big").expect(201);
    const before = calls.length;
    await service.runUntilIdle();
    expect(calls.length).toBe(before);
    const src = await source(s, "Too big");
    expect(src.status).toBe("failed");
    expect(src.lastError).toMatch(/characters of hosted embeddings per month/);
    expect((await usage(s)).calls).toBe(0);
  });
});
