import { readFileSync } from "node:fs";
import path from "node:path";
import type { INestApplication } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activityEvents } from "@atlas/db";
import { addMembership, createApp, ORIGIN, seedUserWithSession, testDb } from "./helpers";

/**
 * VAL-04 / M5: the rule registry API, organization rule settings with an audit trail, and finding overrides
 * through the real edit endpoint — reasoned, recorded in the decision log, stale when the evidence changes, and
 * never a silent change to the architecture.
 */
const DRAWIO = readFileSync(
  path.join(__dirname, "../../../packages/domain/src/import/fixtures/shop.drawio"),
  "utf8",
);

let app: { app: INestApplication; close: () => Promise<void> };
beforeAll(async () => {
  app = await createApp();
});
afterAll(async () => {
  await app.close();
});

type Seed = Awaited<ReturnType<typeof seedUserWithSession>>;
type F = {
  id: string;
  ruleId: string;
  blocking: boolean;
  overridable: boolean;
  override: { state: string } | null;
};
const http = () => request(app.app.getHttpServer());
const orgRoot = (s: Seed) => `/api/v1/orgs/${s.org.slug}`;
const root = (s: Seed) => `${orgRoot(s)}/projects/${s.project.slug}`;
const send = (method: "post" | "put", url: string, cookie: string, body: object = {}) =>
  http()[method](url).set("Cookie", cookie).set("Origin", ORIGIN).send(body);
const get = (url: string, cookie: string) => http().get(url).set("Cookie", cookie);

describe("rule registry API (VAL-04)", () => {
  it("lists every rule with its metadata and the organization's state", async () => {
    const s = await seedUserWithSession("Rule Reader");
    const res = await get(`${orgRoot(s)}/rules`, s.cookie).expect(200);
    const rules = res.body.rules as Record<string, unknown>[];
    expect(rules.length).toBeGreaterThanOrEqual(30);
    const sec1 = rules.find((r) => r.id === "SEC-001")!;
    expect(sec1).toMatchObject({
      version: 1,
      category: "security",
      severity: "high",
      blocking: true,
      enabled: true,
    });
    for (const key of [
      "description",
      "requiredEvidence",
      "remediation",
      "resourceKinds",
      "references",
      "overridable",
    ])
      expect(sec1).toHaveProperty(key);
    expect(rules.find((r) => r.id === "ARCH-001")).toMatchObject({ canDisable: false });
    expect(JSON.stringify(rules)).not.toContain("evaluate");
  });

  it("disabling needs admin rights and a reason, is audited, and changes validation for that org only", async () => {
    const admin = await seedUserWithSession("Rule Admin");
    const other = await seedUserWithSession("Other Org");
    const viewer = await seedUserWithSession("Rule Viewer");
    await addMembership(viewer.user.id, admin.org.id, "VIEWER");

    await send("put", `${orgRoot(admin)}/rules/SEC-007`, viewer.cookie, {
      enabled: false,
      reason: "Viewers may not change rules.",
    }).expect(403);
    await send("put", `${orgRoot(admin)}/rules/SEC-007`, admin.cookie, {
      enabled: false,
      reason: "short",
    }).expect(400);
    await send("put", `${orgRoot(admin)}/rules/ARCH-001`, admin.cookie, {
      enabled: false,
      reason: "Structural rules are always on.",
    }).expect(400);
    await send("put", `${orgRoot(admin)}/rules/SEC-007`, admin.cookie, {
      enabled: false,
      reason: "TLS terminates at CloudFront for every workload here.",
    }).expect(200);

    const mine = await get(`${orgRoot(admin)}/rules`, admin.cookie).expect(200);
    expect(mine.body.rules.find((r: { id: string }) => r.id === "SEC-007")).toMatchObject({
      enabled: false,
      setting: { reason: "TLS terminates at CloudFront for every workload here." },
    });
    const theirs = await get(`${orgRoot(other)}/rules`, other.cookie).expect(200);
    expect(theirs.body.rules.find((r: { id: string }) => r.id === "SEC-007").enabled).toBe(true);

    const { db, pool } = testDb();
    const audit = await db
      .select()
      .from(activityEvents)
      .where(and(eq(activityEvents.organizationId, admin.org.id)));
    await pool.end();
    expect(audit.some((e) => JSON.stringify(e).includes("SEC-007"))).toBe(true);

    await send("put", `${orgRoot(admin)}/rules/SEC-007`, admin.cookie, { enabled: true }).expect(200);
    const back = await get(`${orgRoot(admin)}/rules`, admin.cookie).expect(200);
    expect(back.body.rules.find((r: { id: string }) => r.id === "SEC-007").enabled).toBe(true);
  });
});

describe("finding overrides through the edit endpoint (VAL-04, FIND-03)", () => {
  it("records a reasoned override, unblocks only that finding, goes stale when evidence changes, and can be revoked", async () => {
    const s = await seedUserWithSession("Override Owner");
    const imported = await send("post", `${root(s)}/architecture/import`, s.cookie, {
      fileName: "shop.drawio",
      xml: DRAWIO,
    }).expect(201);
    const v1 = await get(`${root(s)}/architecture/versions/${imported.body.version}`, s.cookie).expect(200);
    const vpc = v1.body.ir.resources.find((r: { kind: string }) => r.kind === "aws.vpc").id as string;

    // A wide-open security group: SEC-003 is blocking and overridable.
    const open = await send(
      "post",
      `${root(s)}/architecture/versions/${imported.body.version}/edits`,
      s.cookie,
      {
        edits: [
          {
            op: "add_resource",
            resource: { id: "admin_sg", kind: "aws.security_group", name: "Admin SG", parentId: vpc },
          },
          { op: "set_property", resourceId: "admin_sg", key: "ingress_cidr_blocks", value: "0.0.0.0/0" },
          { op: "set_property", resourceId: "admin_sg", key: "ingress_ports", value: "8080" },
        ],
      },
    ).expect(201);
    const sec3 = (open.body.findings as F[]).find((f) => f.ruleId === "SEC-003")!;
    expect(sec3).toMatchObject({ blocking: true, overridable: true, override: null });

    // Overrides need a reason; non-overridable findings cannot be overridden.
    await send("post", `${root(s)}/architecture/versions/${open.body.version}/edits`, s.cookie, {
      edits: [{ op: "override_finding", findingId: sec3.id, reason: "ok" }],
    }).expect(400);
    const arch = (open.body.findings as F[]).find((f) => !f.overridable)!;
    const refused = await send(
      "post",
      `${root(s)}/architecture/versions/${open.body.version}/edits`,
      s.cookie,
      {
        edits: [{ op: "override_finding", findingId: arch.id, reason: "Trying to skip a structural rule." }],
      },
    ).expect(400);
    expect(JSON.stringify(refused.body)).toContain("cannot be overridden");

    const reason = "Partner callback port for a two-week migration window; owner approved.";
    const over = await send("post", `${root(s)}/architecture/versions/${open.body.version}/edits`, s.cookie, {
      edits: [{ op: "override_finding", findingId: sec3.id, reason }],
    }).expect(201);
    const overridden = (over.body.findings as F[]).find((f) => f.id === sec3.id)!;
    expect(overridden).toMatchObject({ blocking: false, override: { state: "active" } });
    // The override changes no resource: the security group is exactly as the user set it.
    const v3 = await get(`${root(s)}/architecture/versions/${over.body.version}`, s.cookie).expect(200);
    const sg = v3.body.ir.resources.find((r: { id: string }) => r.id === "admin_sg");
    expect(sg.properties.ingress_cidr_blocks.value).toBe("0.0.0.0/0");
    expect(sg.properties.ingress_ports.value).toBe("8080");
    const log = await get(`${root(s)}/architecture/decisions`, s.cookie).expect(200);
    expect(JSON.stringify(log.body)).toContain(reason);

    // Different evidence (another port opened) → the override no longer applies and the finding blocks again.
    const changed = await send(
      "post",
      `${root(s)}/architecture/versions/${over.body.version}/edits`,
      s.cookie,
      {
        edits: [{ op: "set_property", resourceId: "admin_sg", key: "ingress_ports", value: "8080, 9090" }],
      },
    ).expect(201);
    expect((changed.body.findings as F[]).find((f) => f.id === sec3.id)).toMatchObject({
      blocking: true,
      override: { state: "stale" },
    });

    const revoked = await send(
      "post",
      `${root(s)}/architecture/versions/${changed.body.version}/edits`,
      s.cookie,
      {
        edits: [{ op: "revoke_override", findingId: sec3.id }],
      },
    ).expect(201);
    expect((revoked.body.findings as F[]).find((f) => f.id === sec3.id)).toMatchObject({
      override: null,
      blocking: true,
    });

    // SSH open to the internet is critical and can never be overridden.
    const ssh = await send(
      "post",
      `${root(s)}/architecture/versions/${revoked.body.version}/edits`,
      s.cookie,
      {
        edits: [{ op: "set_property", resourceId: "admin_sg", key: "ingress_ports", value: "22" }],
      },
    ).expect(201);
    expect((ssh.body.findings as F[]).find((f) => f.id === sec3.id)).toMatchObject({
      severity: "critical",
      overridable: false,
    });
    await send("post", `${root(s)}/architecture/versions/${ssh.body.version}/edits`, s.cookie, {
      edits: [{ op: "override_finding", findingId: sec3.id, reason: "We really want SSH open to everyone." }],
    }).expect(400);

    // Approval stays refused while any blocking finding remains.
    const blocked = await send(
      "post",
      `${root(s)}/architecture/versions/${revoked.body.version}/approve`,
      s.cookie,
    ).expect(400);
    expect((blocked.body.findings as F[]).some((f) => f.id === sec3.id)).toBe(true);
  });
});

describe("stored findings staleness (VAL-08)", () => {
  it("flags a saved version whose stored findings no longer match the organization's current rules", async () => {
    const s = await seedUserWithSession("Stale Owner");
    const imported = await send("post", `${root(s)}/architecture/import`, s.cookie, {
      fileName: "shop.drawio",
      xml: DRAWIO,
    }).expect(201);
    const v1 = await get(`${root(s)}/architecture/versions/${imported.body.version}`, s.cookie).expect(200);
    const vpc = v1.body.ir.resources.find((r: { kind: string }) => r.kind === "aws.vpc").id as string;

    // A wide-open security group raises SEC-003, which is stored with the version when it is saved.
    const open = await send(
      "post",
      `${root(s)}/architecture/versions/${imported.body.version}/edits`,
      s.cookie,
      {
        edits: [
          {
            op: "add_resource",
            resource: { id: "admin_sg", kind: "aws.security_group", name: "Admin SG", parentId: vpc },
          },
          { op: "set_property", resourceId: "admin_sg", key: "ingress_cidr_blocks", value: "0.0.0.0/0" },
          { op: "set_property", resourceId: "admin_sg", key: "ingress_ports", value: "8080" },
        ],
      },
    ).expect(201);
    const versionUrl = `${root(s)}/architecture/versions/${open.body.version}`;

    const fresh = await get(versionUrl, s.cookie).expect(200);
    expect((fresh.body.findings as F[]).some((f) => f.ruleId === "SEC-003")).toBe(true);
    expect(fresh.body.storedFindingsStale).toBe(false);

    // The organization disables SEC-003: today's findings differ from the stored ones, so the saved result is stale.
    await send("put", `${orgRoot(s)}/rules/SEC-003`, s.cookie, {
      enabled: false,
      reason: "Verified by an external review, recorded for the audit trail.",
    }).expect(200);
    const stale = await get(versionUrl, s.cookie).expect(200);
    expect((stale.body.findings as F[]).some((f) => f.ruleId === "SEC-003")).toBe(false);
    expect(stale.body.storedFindingsStale).toBe(true);

    // Re-enabling the rule makes the stored findings match again.
    await send("put", `${orgRoot(s)}/rules/SEC-003`, s.cookie, { enabled: true }).expect(200);
    const matching = await get(versionUrl, s.cookie).expect(200);
    expect(matching.body.storedFindingsStale).toBe(false);
  });
});
