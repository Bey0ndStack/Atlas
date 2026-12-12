import type { INestApplication } from "@nestjs/common";
import { desc, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { aiRuns, requirementsMessages, requirementsRevisions } from "@atlas/db";
import { loadAiConfig } from "../src/ai/config";
import { FixtureProvider } from "../src/ai/providers/fixture";
import { ProviderRegistry } from "../src/ai/registry";
import { SseParser, type SseEvent } from "../src/ai/sse";
import { addMembership, createApp, ORIGIN, seedUserWithSession, testDb } from "./helpers";

const REPLY = "Thanks! An online store on AWS for about 50,000 users. Which region should host it?";
const EXTRACTION = {
  reply: REPLY,
  updates: [
    { path: "cloud.provider", value: "aws", basis: "user_stated", quote: "on AWS" },
    { path: "traffic.expectedUsers", value: 50000, basis: "user_stated", quote: "50,000 users" },
  ],
  questions: [{ path: "cloud.regions", question: "Which AWS region should host the store?" }],
};
const PROMPT = "An online store on AWS for 50,000 users";

let fixture: FixtureProvider;
let app: INestApplication;
let close: () => Promise<void>;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  fixture = new FixtureProvider();
  ({ app, close } = await createApp({ registry: new ProviderRegistry(loadAiConfig({}), [fixture]) }));
});
afterAll(async () => close());
beforeEach(() => {
  fixture.requests.length = 0;
  (fixture as unknown as { queue: unknown[] }).queue.length = 0;
});

const base = (s: { org: { slug: string }; project: { slug: string } }) =>
  `/api/v1/orgs/${s.org.slug}/projects/${s.project.slug}/requirements`;
const stream = (url: string, cookie: string, body: object = { content: PROMPT }) =>
  http()
    .post(url)
    .set("Cookie", cookie)
    .set("Origin", ORIGIN)
    .buffer(true)
    .parse((res, cb) => {
      let text = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => (text += c));
      res.on("end", () => cb(null, text));
    })
    .send(body);
const events = (text: unknown): SseEvent[] => new SseParser().push(String(text));

describe("POST requirements/messages/stream", () => {
  it("streams the reply, then sends the same validated result the JSON endpoint returns", async () => {
    const s = await seedUserWithSession("Streamer");
    fixture.enqueue(EXTRACTION);
    const res = await stream(`${base(s)}/messages/stream`, s.cookie).expect(200);

    expect(res.headers["content-type"]).toContain("text/event-stream");
    expect(res.headers["cache-control"]).toContain("no-transform"); // keeps compression and proxies from buffering
    expect(res.headers["x-accel-buffering"]).toBe("no");

    const evs = events(res.body);
    const deltas = evs
      .filter((e) => e.event === "delta")
      .map((e) => (JSON.parse(e.data) as { text: string }).text);
    const done = evs.filter((e) => e.event === "done");
    expect(evs.at(-1)?.event).toBe("done");
    expect(done).toHaveLength(1);
    expect(evs.some((e) => e.event === "error")).toBe(false);

    expect(deltas.length).toBeGreaterThan(1); // arrived in pieces, not in one block
    expect(deltas.join("")).toBe(REPLY);

    const body = JSON.parse(done[0]!.data);
    expect(body.message).toMatchObject({ role: "assistant", content: REPLY });
    expect(body.revision).toBe(1);
    expect(body.applied.map((a: { path: string }) => a.path).sort()).toEqual([
      "cloud.provider",
      "traffic.expectedUsers",
    ]);

    // Stored exactly like the non-streaming path (AI-08), and audited.
    const state = await http().get(base(s)).set("Cookie", s.cookie).expect(200);
    expect(state.body.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
    expect(state.body.messages[1].content).toBe(REPLY);
    const { db, pool } = testDb();
    const runs = await db.select().from(aiRuns).where(eq(aiRuns.organizationId, s.org.id));
    expect(runs).toEqual([expect.objectContaining({ role: "analyst", outcome: "ok" })]);
    await pool.end();
  });

  it("applies the same validation: a fabricated quote is downgraded even though its reply streamed", async () => {
    const s = await seedUserWithSession("StreamValidation");
    fixture.enqueue({
      reply: "Got it.",
      updates: [{ path: "cloud.provider", value: "aws", basis: "user_stated", quote: "never said this" }],
      questions: [],
    });
    const res = await stream(`${base(s)}/messages/stream`, s.cookie).expect(200);
    const done = events(res.body).find((e) => e.event === "done");
    const body = JSON.parse(done!.data);
    expect(body.skipped).toEqual([{ path: "cloud.provider", reason: "unverified_quote" }]);
    expect(body.ir.cloud.provider.provenance.state).not.toBe("specified");
  });

  it("answers a failure before streaming with the ordinary JSON error, and keeps the user's message", async () => {
    const s = await seedUserWithSession("StreamFail");
    // Nothing queued: the fixture provider fails, like an unreachable model.
    const res = await http()
      .post(`${base(s)}/messages/stream`)
      .set("Cookie", s.cookie)
      .set("Origin", ORIGIN)
      .send({ content: PROMPT })
      .expect(502);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body).toMatchObject({ code: "ai_unavailable", retryable: true });
    const state = await http().get(base(s)).set("Cookie", s.cookie).expect(200);
    expect(state.body.messages.map((m: { role: string }) => m.role)).toEqual(["user"]);
  });

  it("validates the body and the caller before doing anything", async () => {
    const s = await seedUserWithSession("StreamGuard");
    await stream(`${base(s)}/messages/stream`, s.cookie, { content: "   " }).expect(400);

    const outsider = await seedUserWithSession("StreamOutsider");
    await stream(`${base(s)}/messages/stream`, outsider.cookie).expect(404);

    const viewer = await seedUserWithSession("StreamViewer");
    await addMembership(viewer.user.id, s.org.id, "VIEWER");
    await stream(`${base(s)}/messages/stream`, viewer.cookie).expect(403);

    await http()
      .post(`${base(s)}/messages/stream`)
      .set("Cookie", s.cookie)
      .set("Origin", "http://evil.example")
      .send({ content: PROMPT })
      .expect(403);
    expect(fixture.requests).toHaveLength(0);
  });

  it("retry/stream re-runs the analyst on the unanswered message without storing it twice", async () => {
    const s = await seedUserWithSession("StreamRetry");
    await http()
      .post(`${base(s)}/messages/stream`)
      .set("Cookie", s.cookie)
      .set("Origin", ORIGIN)
      .send({ content: PROMPT })
      .expect(502); // fixture queue empty: the message is saved, no answer
    fixture.enqueue(EXTRACTION);
    const res = await stream(`${base(s)}/messages/retry/stream`, s.cookie, {}).expect(200);
    expect(events(res.body).at(-1)?.event).toBe("done");
    const state = await http().get(base(s)).set("Cookie", s.cookie).expect(200);
    expect(state.body.messages.map((m: { role: string }) => m.role)).toEqual(["user", "assistant"]);
  });

  it("stops the model call when the client disconnects, records the cancellation and stores no answer", async () => {
    const s = await seedUserWithSession("StreamCancel");
    fixture.enqueue(EXTRACTION);
    process.env.ATLAS_AI_FIXTURE_STREAM_MS = "25"; // slow enough that the client can leave mid-answer
    await app.listen(0);
    try {
      const addr = app.getHttpServer().address() as { port: number };
      const ac = new AbortController();
      const res = await fetch(`http://127.0.0.1:${addr.port}${base(s)}/messages/stream`, {
        method: "POST",
        headers: { "content-type": "application/json", cookie: s.cookie, origin: ORIGIN },
        body: JSON.stringify({ content: PROMPT }),
        signal: ac.signal,
      });
      expect(res.status).toBe(200);
      const reader = res.body!.getReader();
      const first = await reader.read(); // the first delta arrives…
      expect(new TextDecoder().decode(first.value)).toContain("event: delta");
      ac.abort(); // …then the user presses Stop
      await reader.read().catch(() => undefined);

      const { db, pool } = testDb();
      let runs: { outcome: string }[] = [];
      for (let i = 0; i < 40 && !runs.length; i++) {
        await new Promise((r) => setTimeout(r, 50));
        runs = await db.select().from(aiRuns).where(eq(aiRuns.organizationId, s.org.id));
      }
      expect(runs).toEqual([expect.objectContaining({ role: "analyst", outcome: "cancelled" })]);
      const msgs = await db
        .select({ role: requirementsMessages.role })
        .from(requirementsMessages)
        .where(eq(requirementsMessages.projectId, s.project.id));
      expect(msgs).toEqual([{ role: "user" }]); // the user's message is kept so it can be retried
      const revs = await db
        .select({ revision: requirementsRevisions.revision })
        .from(requirementsRevisions)
        .where(eq(requirementsRevisions.projectId, s.project.id))
        .orderBy(desc(requirementsRevisions.revision));
      expect(revs).toEqual([]); // nothing was applied
      await pool.end();
    } finally {
      delete process.env.ATLAS_AI_FIXTURE_STREAM_MS;
    }
  });
});
