import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { knowledgeSources, organizations } from "@atlas/db";
import { limitFor } from "@atlas/domain";
import { createApp, fixtureFetcher, ORIGIN, seedUserWithSession, testDb } from "./helpers";

/**
 * Per-organization private document limit (#115): enforced by the API before a source is stored, counted per
 * organization only, safe under concurrent requests, and reported in the knowledge status.
 */
let app: { app: INestApplication; close: () => Promise<void> };
beforeAll(async () => {
  app = await createApp({ fetcher: fixtureFetcher() });
});
afterAll(async () => app.close());

type Seed = Awaited<ReturnType<typeof seedUserWithSession>>;
const base = (s: Seed) => `/api/v1/orgs/${s.org.slug}/knowledge`;
const http = () => request(app.app.getHttpServer());
const add = (s: Seed, i: number | string) =>
  http()
    .post(`${base(s)}/sources`)
    .set("Cookie", s.cookie)
    .set("Origin", ORIGIN)
    .send({
      name: `Runbook ${i}`,
      content: `# Runbook ${i}\n\nRotate the ${i} credentials every quarter and record the change in the ops log.`,
    });
const status = (s: Seed) =>
  http()
    .get(`${base(s)}/status`)
    .set("Cookie", s.cookie)
    .expect(200);
const stored = async (s: Seed) => {
  const { db, pool } = testDb();
  const rows = await db.select().from(knowledgeSources).where(eq(knowledgeSources.organizationId, s.org.id));
  await pool.end();
  return rows;
};
const setPlan = async (s: Seed, planKey: string) => {
  const { db, pool } = testDb();
  await db.update(organizations).set({ planKey }).where(eq(organizations.id, s.org.id));
  await pool.end();
};

const LIMIT = limitFor("community", "privateDocuments")!;

describe("private document limit (#115)", () => {
  it("community allows a fixed number of private documents; the next one is refused by the API and not stored", async () => {
    expect(LIMIT).toBeGreaterThan(0);
    const s = await seedUserWithSession("Doc Limit");
    expect((await status(s)).body.privateDocuments).toEqual({ used: 0, limit: LIMIT });
    for (let i = 0; i < LIMIT; i++) await add(s, i).expect(201);
    const refused = await add(s, "over").expect(402);
    expect(refused.body.code).toBe("entitlement");
    expect(refused.body.message).toContain(`${LIMIT} private documents`);
    expect(await stored(s)).toHaveLength(LIMIT);
    expect((await status(s)).body.privateDocuments).toEqual({ used: LIMIT, limit: LIMIT });

    // Removing one frees a slot.
    const first = (await stored(s))[0]!;
    await http()
      .delete(`${base(s)}/sources/${first.id}`)
      .set("Cookie", s.cookie)
      .set("Origin", ORIGIN)
      .expect(200);
    await add(s, "after-delete").expect(201);
    await add(s, "over-again").expect(402);
  });

  it("counts per organization: another workspace is unaffected by one at its limit", async () => {
    const full = await seedUserWithSession("Doc Full");
    const other = await seedUserWithSession("Doc Other");
    for (let i = 0; i < LIMIT; i++) await add(full, `f${i}`).expect(201);
    await add(full, "f-over").expect(402);
    await add(other, "o1").expect(201);
    expect((await status(other)).body.privateDocuments).toEqual({ used: 1, limit: LIMIT });
  });

  it("concurrent additions cannot overshoot the limit", async () => {
    // 30 simultaneous requests one slot below the limit, three times. Without the per-organization lock this
    // stored 11–13 documents in most rounds; with it, exactly one request wins each time.
    for (let round = 0; round < 3; round++) {
      const s = await seedUserWithSession(`Doc Race ${round}`);
      for (let i = 0; i < LIMIT - 1; i++) await add(s, `r${i}`).expect(201);
      const results = await Promise.all(Array.from({ length: 30 }, (_, i) => add(s, `race${i}`)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(1);
      expect(results.filter((r) => r.status === 402)).toHaveLength(29);
      expect(await stored(s)).toHaveLength(LIMIT);
    }
  });

  it("follows the plan: an unlimited plan reports no limit and accepts more", async () => {
    const s = await seedUserWithSession("Doc Enterprise");
    await setPlan(s, "enterprise");
    for (let i = 0; i <= LIMIT; i++) await add(s, `e${i}`).expect(201);
    expect((await status(s)).body.privateDocuments).toEqual({ used: LIMIT + 1, limit: null });
  });
});
