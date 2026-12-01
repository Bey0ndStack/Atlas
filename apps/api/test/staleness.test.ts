import type { INestApplication } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { architectureVersions } from "@atlas/db";
import { createApp, ORIGIN, seedUserWithSession, testDb } from "./helpers";

/**
 * VAL-08: findings are recalculated on every read, and stored findings or approvals that no longer match today's
 * rules are flagged — after an organization rule setting changes, after a rule's version changes, and after the
 * requirements change. Staleness never rewrites the stored version, and one organization's rule settings never
 * make another organization's versions stale.
 */
let app: { app: INestApplication; close: () => Promise<void> };
beforeAll(async () => {
  app = await createApp();
});
afterAll(async () => {
  await app.close();
});

type Seed = Awaited<ReturnType<typeof seedUserWithSession>>;
type F = { id: string; ruleId: string; blocking: boolean; ruleVersion: number };
const http = () => request(app.app.getHttpServer());
const orgRoot = (s: Seed) => `/api/v1/orgs/${s.org.slug}`;
const root = (s: Seed) => `${orgRoot(s)}/projects/${s.project.slug}`;
const post = (url: string, cookie: string, body: object = {}) =>
  http().post(url).set("Cookie", cookie).set("Origin", ORIGIN).send(body);
const put = (url: string, cookie: string, body: object) =>
  http().put(url).set("Cookie", cookie).set("Origin", ORIGIN).send(body);
const get = (url: string, cookie: string) => http().get(url).set("Cookie", cookie);
const version = (s: Seed, v: number) => get(`${root(s)}/architecture/versions/${v}`, s.cookie).expect(200);

const SHOP: Record<string, unknown> = {
  "workload.type": "web_application",
  "cloud.regions": ["eu-west-1"],
  "traffic.expectedUsers": 50000,
  "availability.target": "high",
  "data.classification": "internal",
  "security.publicExposure": "internet_facing",
  "budget.priority": "balanced",
  "preferences.compute": "containers",
};

/**
 * An approvable ECS Fargate version with one wide-open security group. SEC-003 blocks it; the caller decides
 * whether that rule is enabled for the organization.
 */
async function withOpenSecurityGroup(name: string) {
  const s = await seedUserWithSession(name);
  for (const [p, value] of Object.entries(SHOP))
    await post(`${root(s)}/requirements/decisions`, s.cookie, { action: "set", path: p, value }).expect(201);
  await post(`${root(s)}/requirements/approve`, s.cookie).expect(201);
  const gen = await post(`${root(s)}/architecture/alternatives`, s.cookie).expect(201);
  const v1 = gen.body.alternatives[0].version as number;
  const ir = (await version(s, v1)).body.ir as { resources: { id: string; kind: string }[] };
  const vpc = ir.resources.find((r) => r.kind === "aws.vpc")!.id;
  const edited = await post(`${root(s)}/architecture/versions/${v1}/edits`, s.cookie, {
    edits: [
      {
        op: "set_property",
        resourceId: "app_task",
        key: "container_image",
        value: "123456789012.dkr.ecr.eu-west-1.amazonaws.com/shop:2",
      },
      { op: "set_property", resourceId: "app_task", key: "container_port", value: 8080 },
      { op: "approve_all_proposed" },
      {
        op: "add_resource",
        resource: { id: "partner_sg", kind: "aws.security_group", name: "Partner SG", parentId: vpc },
      },
      { op: "set_property", resourceId: "partner_sg", key: "ingress_cidr_blocks", value: "0.0.0.0/0" },
      { op: "set_property", resourceId: "partner_sg", key: "ingress_ports", value: "8443" },
      { op: "set_property", resourceId: "partner_sg", key: "description", value: "Partner callbacks" },
    ],
  }).expect(201);
  return { s, v: edited.body.version as number, findings: edited.body.findings as F[] };
}

const setRule = (s: Seed, rule: string, enabled: boolean) =>
  put(
    `${orgRoot(s)}/rules/${rule}`,
    s.cookie,
    enabled ? { enabled } : { enabled, reason: "Partner traffic is filtered upstream by the firewall team." },
  ).expect(200);

describe("stored findings staleness (VAL-08)", () => {
  it("a freshly saved version is not stale; disabling and re-enabling a rule toggles staleness without rewriting it", async () => {
    const { s, v, findings } = await withOpenSecurityGroup("Stale Rules");
    expect(findings.some((f) => f.ruleId === "SEC-003" && f.blocking)).toBe(true);
    const fresh = await version(s, v);
    expect(fresh.body.storedFindingsStale).toBe(false);

    await setRule(s, "SEC-003", false);
    const disabled = await version(s, v);
    expect(disabled.body.storedFindingsStale).toBe(true);
    // Current findings follow today's rules; the stored copy is untouched.
    expect((disabled.body.findings as F[]).some((f) => f.ruleId === "SEC-003")).toBe(false);
    const { db, pool } = testDb();
    const [row] = await db
      .select({ findings: architectureVersions.findings })
      .from(architectureVersions)
      .where(and(eq(architectureVersions.projectId, s.project.id), eq(architectureVersions.version, v)));
    expect((row!.findings as F[]).some((f) => f.ruleId === "SEC-003")).toBe(true);
    await pool.end();

    await setRule(s, "SEC-003", true);
    expect((await version(s, v)).body.storedFindingsStale).toBe(false);
  });

  it("is stale when a rule's version differs from the one the finding was stored with", async () => {
    const { s, v } = await withOpenSecurityGroup("Stale Version");
    expect((await version(s, v)).body.storedFindingsStale).toBe(false);
    // Simulate a rule upgrade since this version was saved: the stored SEC-003 finding carries an older version.
    const { db, pool } = testDb();
    const where = and(eq(architectureVersions.projectId, s.project.id), eq(architectureVersions.version, v));
    const [row] = await db
      .select({ findings: architectureVersions.findings })
      .from(architectureVersions)
      .where(where);
    const current = (row!.findings as F[]).find((f) => f.ruleId === "SEC-003")!.ruleVersion;
    const older = (row!.findings as F[]).map((f) =>
      f.ruleId === "SEC-003" ? { ...f, ruleVersion: current + 1 } : f,
    );
    await db.update(architectureVersions).set({ findings: older }).where(where);
    await pool.end();
    expect((await version(s, v)).body.storedFindingsStale).toBe(true);
  });

  it("is stale when requirements change what a rule decides", async () => {
    const { s, v } = await withOpenSecurityGroup("Stale Requirements");
    const before = await version(s, v);
    expect(before.body.storedFindingsStale).toBe(false);
    await post(`${root(s)}/requirements/decisions`, s.cookie, {
      action: "set",
      path: "security.publicExposure",
      value: "internal_only",
    }).expect(201);
    const after = await version(s, v);
    const ids = (x: { body: { findings: F[] } }) =>
      x.body.findings.map((f) => `${f.id}:${f.blocking}`).sort();
    expect(ids(after)).not.toEqual(ids(before));
    expect(after.body.storedFindingsStale).toBe(true);
  });

  it("another organization's rule settings never make this organization's versions stale", async () => {
    const mine = await withOpenSecurityGroup("Stale Mine");
    const theirs = await seedUserWithSession("Stale Theirs");
    await setRule(theirs, "SEC-003", false);
    const v = await version(mine.s, mine.v);
    expect(v.body.storedFindingsStale).toBe(false);
    expect((v.body.findings as F[]).some((f) => f.ruleId === "SEC-003" && f.blocking)).toBe(true);
  });
});

describe("approval staleness after a rule change (VAL-08)", () => {
  it("an approval made while a blocking rule was disabled goes stale, with the rule named, when it is re-enabled", async () => {
    const { s, v } = await withOpenSecurityGroup("Stale Approval");
    // Blocked while SEC-003 is on.
    await post(`${root(s)}/architecture/versions/${v}/approve`, s.cookie).expect(400);

    // The organization disables SEC-003. The version saved under the old settings is now flagged as stale.
    await setRule(s, "SEC-003", false);
    expect((await version(s, v)).body.storedFindingsStale).toBe(true);
    // A new version saved under today's settings stores findings without SEC-003 and can be approved.
    const saved = await post(`${root(s)}/architecture/versions/${v}/edits`, s.cookie, {
      edits: [{ op: "rename_resource", resourceId: "partner_sg", name: "Partner callbacks SG" }],
    }).expect(201);
    const v2 = saved.body.version as number;
    expect((saved.body.findings as F[]).some((f) => f.ruleId === "SEC-003")).toBe(false);
    expect((await version(s, v2)).body.storedFindingsStale).toBe(false);
    await post(`${root(s)}/architecture/versions/${v2}/approve`, s.cookie).expect(201);
    let o = await get(`${root(s)}/architecture`, s.cookie).expect(200);
    expect(o.body.approval).toEqual({ version: v2, stale: false, reasons: [] });

    // Re-enabling the rule makes both the approval and the stored findings stale, and blocks generation.
    await setRule(s, "SEC-003", true);
    o = await get(`${root(s)}/architecture`, s.cookie).expect(200);
    expect(o.body.approval.version).toBe(v2);
    expect(o.body.approval.stale).toBe(true);
    expect(o.body.approval.reasons.join(" ")).toMatch(/blocking finding.*SEC-003/);
    const after = await version(s, v2);
    expect(after.body.storedFindingsStale).toBe(true);
    expect(after.body.generatable).toBe(false);
  });
});
