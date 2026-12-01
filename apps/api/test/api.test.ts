import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMembership, createApp, revokeSessions, seedUserWithSession } from "./helpers";

let app: INestApplication;
let close: () => Promise<void>;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  ({ app, close } = await createApp());
});
afterAll(async () => close());

describe("health (public)", () => {
  it("reports database readiness without a session", async () => {
    const res = await http().get("/api/v1/health").expect(200);
    expect(res.body).toEqual({ status: "ok", service: "api", database: "ok" });
  });
});

describe("authentication shared with the web app (MIG-03, AUTH-04)", () => {
  it("rejects requests without a session cookie", async () => {
    await http().get("/api/v1/me").expect(401);
  });

  it("accepts a session created the way the web app creates it", async () => {
    const s = await seedUserWithSession("Ada");
    const res = await http().get("/api/v1/me").set("Cookie", s.cookie).expect(200);
    expect(res.body.user).toMatchObject({ id: s.user.id, email: s.user.email, emailVerified: true });
    expect(res.body.organizations).toEqual([
      { slug: s.org.slug, name: s.org.name, kind: "PERSONAL", role: "OWNER" },
    ]);
  });

  it("rejects unknown, expired, revoked and suspended sessions", async () => {
    await http().get("/api/v1/me").set("Cookie", "atlas_session=not-a-real-token").expect(401);
    const expired = await seedUserWithSession("Expired", { expired: true });
    await http().get("/api/v1/me").set("Cookie", expired.cookie).expect(401);
    const suspended = await seedUserWithSession("Suspended", { suspended: true });
    await http().get("/api/v1/me").set("Cookie", suspended.cookie).expect(401);
    const revoked = await seedUserWithSession("Revoked");
    await http().get("/api/v1/me").set("Cookie", revoked.cookie).expect(200);
    await revokeSessions(revoked.user.id); // what sign-out / password reset do in the web app
    await http().get("/api/v1/me").set("Cookie", revoked.cookie).expect(401);
  });
});

describe("tenant isolation (ORG-02, E2E-09)", () => {
  it("returns 404 for another organization's workspace and projects, by org slug or project slug", async () => {
    const alice = await seedUserWithSession("Alice");
    const mallory = await seedUserWithSession("Mallory");
    await http().get(`/api/v1/orgs/${alice.org.slug}/projects`).set("Cookie", mallory.cookie).expect(404);
    await http()
      .get(`/api/v1/orgs/${alice.org.slug}/projects/${alice.project.slug}`)
      .set("Cookie", mallory.cookie)
      .expect(404);
    await http()
      .get(`/api/v1/orgs/${mallory.org.slug}/projects/${alice.project.slug}`)
      .set("Cookie", mallory.cookie)
      .expect(404);
    await http().get(`/api/v1/orgs/does-not-exist/projects`).set("Cookie", mallory.cookie).expect(404);

    const own = await http()
      .get(`/api/v1/orgs/${alice.org.slug}/projects`)
      .set("Cookie", alice.cookie)
      .expect(200);
    expect(own.body.projects.map((p: { slug: string }) => p.slug)).toEqual([alice.project.slug]);
  });
});

describe("RBAC (RBAC-01)", () => {
  it.each(["ADMIN", "MEMBER", "VIEWER"] as const)("%s members can read projects", async (role) => {
    const owner = await seedUserWithSession(`Owner ${role}`);
    const other = await seedUserWithSession(`Other ${role}`);
    await addMembership(other.user.id, owner.org.id, role);
    const res = await http()
      .get(`/api/v1/orgs/${owner.org.slug}/projects`)
      .set("Cookie", other.cookie)
      .expect(200);
    expect(res.body.projects).toHaveLength(1);
  });
});

describe("AI provider status (AI-01)", () => {
  it("requires a session and reports unconfigured providers without secrets", async () => {
    await http().get("/api/v1/ai/providers").expect(401);
    const s = await seedUserWithSession("Ai");
    const res = await http().get("/api/v1/ai/providers").set("Cookie", s.cookie).expect(200);
    expect(res.body.providers.map((p: { id: string }) => p.id)).toEqual([
      "anthropic",
      "openai",
      "gemini",
      "xai",
    ]);
    for (const p of res.body.providers) expect(p).not.toHaveProperty("apiKey");
  });
});
