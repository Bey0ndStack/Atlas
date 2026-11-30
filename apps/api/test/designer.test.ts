import { readFileSync } from "node:fs";
import path from "node:path";
import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aiRuns, architectureVersions } from "@atlas/db";
import { loadAiConfig } from "../src/ai/config";
import { FixtureProvider } from "../src/ai/providers/fixture";
import { ProviderRegistry } from "../src/ai/registry";
import { LlmProviderError, type LlmProvider, type LlmRequest, type ProviderId } from "../src/ai/types";
import { addMembership, createApp, ORIGIN, seedUserWithSession, testDb } from "./helpers";

/** Deterministic provider with a configurable id, so several distinct providers can take part in one run. */
class Scripted implements LlmProvider {
  readonly model: string;
  readonly requests: LlmRequest[] = [];
  queue: string[] = [];
  constructor(readonly id: ProviderId) {
    this.model = `${id}-fixture`;
  }
  async complete(req: LlmRequest) {
    this.requests.push(req);
    const next = this.queue.shift();
    if (!next) throw new LlmProviderError(this.id, "no fixture response queued", false);
    return { text: next, provider: this.id, model: this.model, usage: { inputTokens: 3, outputTokens: 4 } };
  }
}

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
const narrative = (pick: "ecs_fargate" | "ec2_autoscaling") => ({
  alternatives: [
    {
      pattern: "ecs_fargate",
      overview: `Fargate view by an architect who picks ${pick}.`,
      pros: ["No hosts"],
      cons: ["Unit price"],
      openQuestions: [],
      confidence: 0.8,
    },
    {
      pattern: "ec2_autoscaling",
      overview: `EC2 view by an architect who picks ${pick}.`,
      pros: ["Cheaper steady"],
      cons: ["Patching"],
      openQuestions: [],
      confidence: 0.7,
    },
  ],
  recommendation: { pattern: pick, reason: `Recommended ${pick} for this workload and team.` },
});
const REVIEW = {
  reviews: [
    {
      pattern: "ecs_fargate",
      concerns: [{ severity: "low", text: "Add a WAF to the ALB." }],
      agreesWithRecommendation: true,
    },
    {
      pattern: "ec2_autoscaling",
      concerns: [{ severity: "high", text: "AMI patching is manual." }],
      agreesWithRecommendation: false,
    },
  ],
};
const DRAWIO = readFileSync(
  path.join(__dirname, "../../../packages/domain/src/import/fixtures/shop.drawio"),
  "utf8",
);

let fixture: FixtureProvider;
let gemini: Scripted;
let openai: Scripted;
let ai: { app: INestApplication; close: () => Promise<void> };
let plain: { app: INestApplication; close: () => Promise<void> };

beforeAll(async () => {
  fixture = new FixtureProvider();
  gemini = new Scripted("gemini");
  openai = new Scripted("openai");
  ai = await createApp({
    registry: new ProviderRegistry(
      loadAiConfig({ ATLAS_AI_ARCHITECTS: "gemini", ATLAS_AI_REVIEWER: "openai" }),
      [fixture, gemini, openai],
    ),
  });
  plain = await createApp();
});
afterAll(async () => {
  await ai.close();
  await plain.close();
});

type Seed = Awaited<ReturnType<typeof seedUserWithSession>>;
const root = (s: Seed) => `/api/v1/orgs/${s.org.slug}/projects/${s.project.slug}`;
const http = (a: INestApplication) => request(a.getHttpServer());
const post = (a: INestApplication, url: string, cookie: string, body: object = {}) =>
  http(a).post(url).set("Cookie", cookie).set("Origin", ORIGIN).send(body);
const get = (a: INestApplication, url: string, cookie: string) => http(a).get(url).set("Cookie", cookie);

async function generated(name: string, a = plain.app) {
  const s = await seedUserWithSession(name);
  for (const [p, value] of Object.entries(SHOP))
    await post(a, `${root(s)}/requirements/decisions`, s.cookie, { action: "set", path: p, value }).expect(
      201,
    );
  await post(a, `${root(s)}/requirements/approve`, s.cookie).expect(201);
  const gen = await post(a, `${root(s)}/architecture/alternatives`, s.cookie).expect(201);
  return { s, gen: gen.body };
}

describe("independent architects (AI-05)", () => {
  it("two architects propose independently, disagreement is kept, reviewer is a third provider", async () => {
    gemini.queue.push(JSON.stringify(narrative("ec2_autoscaling")));
    fixture.enqueue(narrative("ecs_fargate"));
    openai.queue.push(JSON.stringify(REVIEW));
    const { s, gen } = await generated("Panel", ai.app);
    const report = gen.set.agentReport;
    expect(report.architects.map((x: { provider: string }) => x.provider)).toEqual(["gemini", "fixture"]);
    expect(report.architectDisagreement.patterns.sort()).toEqual(["ec2_autoscaling", "ecs_fargate"]);
    expect(report.review).toMatchObject({ provider: "openai", disagreements: ["ec2_autoscaling"] });
    // Independence: neither architect saw the other's proposal; the reviewer saw both.
    expect(JSON.stringify(gemini.requests[0]!.messages)).not.toMatch(/architect who picks/);
    expect(JSON.stringify(fixture.requests.at(-1)!.messages)).not.toMatch(/architect who picks/);
    const reviewInput = openai.requests[0]!.messages.map((m) => m.content).join("\n");
    expect(reviewInput).toMatch(/"architect":"gemini"/);
    expect(reviewInput).toMatch(/"architect":"fixture"/);
    // The narrative shown comes from the first architect; scores and IR stay rule-based.
    expect(gen.alternatives[0].summary.overview).toMatch(/picks ec2_autoscaling/);
    expect(gen.alternatives[0].pattern).toBe("ecs_fargate");
    const { db, pool } = testDb();
    const runs = await db.select().from(aiRuns).where(eq(aiRuns.projectId, s.project.id));
    expect(runs.map((r) => `${r.role}:${r.provider}`).sort()).toEqual([
      "architect:fixture",
      "architect:gemini",
      "reviewer:openai",
    ]);
    await pool.end();
  });

  it("records a single-architect run honestly when the second architect fails", async () => {
    gemini.queue.push("not json", "not json", "not json");
    fixture.enqueue(narrative("ecs_fargate"));
    openai.queue.push(JSON.stringify(REVIEW));
    const { gen } = await generated("PanelFail", ai.app);
    expect(gen.set.agentReport.architects).toHaveLength(1);
    expect(gen.set.agentReport.architectFailures[0]).toMatchObject({
      provider: "gemini",
      outcome: "invalid_output",
    });
    expect(gen.set.agentReport.panelNote).toMatch(/Only one architect/);
  });
});

describe("cost assumptions on alternatives (ALT-02)", () => {
  it("each alternative carries rough, IR-derived cost drivers labelled as not a price", async () => {
    const { gen } = await generated("Cost");
    for (const a of gen.alternatives) {
      expect(a.summary.cost.basis).toBe("rough_assumptions");
      expect(a.summary.cost.disclaimer).toMatch(/not a price/);
      expect(a.summary.cost.drivers.length).toBeGreaterThan(3);
    }
  });
});

describe("combining alternatives (ALT-04)", () => {
  it("combines valid layers into a new version and refuses incompatible combinations", async () => {
    const { s, gen } = await generated("Combine");
    const [v1, v2] = gen.alternatives.map((a: { version: number }) => a.version);
    const ok = await post(plain.app, `${root(s)}/architecture/combine`, s.cookie, {
      base: v1,
      donor: v2,
      take: ["compute"],
      rationale: "Fargate network, EC2 hosts.",
    }).expect(201);
    const combined = await get(
      plain.app,
      `${root(s)}/architecture/versions/${ok.body.version}`,
      s.cookie,
    ).expect(200);
    expect(combined.body).toMatchObject({ source: "combined", parentVersion: v1, status: "draft" });
    expect(combined.body.ir.resources.map((r: { id: string }) => r.id)).toContain("app_asg");

    await post(plain.app, `${root(s)}/architecture/combine`, s.cookie, {
      base: v1,
      donor: v1,
      take: ["compute"],
    }).expect(400);
    await post(plain.app, `${root(s)}/architecture/combine`, s.cookie, {
      base: v1,
      donor: v2,
      take: ["warp"],
    }).expect(400);
    // Break the base network, then try again: refused with the concrete reason.
    const rels = (await get(plain.app, `${root(s)}/architecture/versions/${v1}`, s.cookie)).body.ir
      .relationships as { id: string; from: string; to: string }[];
    const cut = await post(plain.app, `${root(s)}/architecture/versions/${v1}/edits`, s.cookie, {
      edits: [
        ...rels
          .filter((r) => r.from === "private_b" || r.to === "private_b")
          .map((r) => ({ op: "remove_relationship", relationshipId: r.id })),
        { op: "remove_resource", resourceId: "private_b" },
      ],
    }).expect(201);
    const bad = await post(plain.app, `${root(s)}/architecture/combine`, s.cookie, {
      base: cut.body.version,
      donor: v2,
      take: ["compute"],
    }).expect(400);
    expect(bad.body.code).toBe("invalid_combination");
    expect(bad.body.reasons.join(" ")).toMatch(/needs private_b/);

    await post(plain.app, `${root(s)}/architecture/versions/${v2}/decisions`, s.cookie, {
      action: "reject",
      rationale: "No EC2.",
    }).expect(201);
    const rej = await post(plain.app, `${root(s)}/architecture/combine`, s.cookie, {
      base: v1,
      donor: v2,
      take: ["compute"],
    }).expect(400);
    expect(rej.body.message).toMatch(/Reconsider v2/);
    const log = await get(plain.app, `${root(s)}/architecture/decisions`, s.cookie).expect(200);
    expect(log.body.decisions.find((d: { kind: string }) => d.kind === "combine")).toMatchObject({
      rationale: "Fargate network, EC2 hosts.",
      details: { layers: ["compute"] },
    });
  });
});

describe("designer persistence (VIS-03, VIS-04)", () => {
  it("edits persist layout and annotations, findings update, restore keeps history, approvals go stale visibly", async () => {
    const { s, gen } = await generated("Designer");
    const v1 = gen.alternatives[0].version;
    const before = await get(plain.app, `${root(s)}/architecture/versions/${v1}`, s.cookie).expect(200);
    expect(
      before.body.findings.some(
        (f: { ruleId: string; resourceIds: string[] }) =>
          f.ruleId === "ARCH-006" && f.resourceIds.includes("app_task"),
      ),
    ).toBe(true);

    const e = await post(plain.app, `${root(s)}/architecture/versions/${v1}/edits`, s.cookie, {
      edits: [
        { op: "move", resourceId: "web_alb", x: 120, y: 40 },
        {
          op: "set_property",
          resourceId: "app_task",
          key: "container_image",
          value: "123456789012.dkr.ecr.eu-west-1.amazonaws.com/shop:2",
        },
        { op: "set_property", resourceId: "app_task", key: "container_port", value: 8080 },
        { op: "add_annotation", statement: "Payments go to a PCI provider.", affects: ["app_service"] },
      ],
    }).expect(201);
    // Reload from the database.
    const after = await get(plain.app, `${root(s)}/architecture/versions/${e.body.version}`, s.cookie).expect(
      200,
    );
    const alb = after.body.ir.resources.find((r: { id: string }) => r.id === "web_alb");
    expect(alb.layout).toEqual({ x: 120, y: 40 });
    expect(after.body.ir.assumptions.at(-1).statement).toMatch(/PCI/);
    expect(
      after.body.findings.some(
        (f: { ruleId: string; resourceIds: string[] }) =>
          f.ruleId === "ARCH-006" && f.resourceIds.includes("app_task"),
      ),
    ).toBe(false);
    expect(
      after.body.ir.resources.find((r: { id: string }) => r.id === "app_task").properties.container_port
        .provenance.state,
    ).toBe("specified");
    // The original is untouched.
    const again = await get(plain.app, `${root(s)}/architecture/versions/${v1}`, s.cookie).expect(200);
    expect(again.body.ir.resources.find((r: { id: string }) => r.id === "web_alb").layout).toBeUndefined();

    // Approve, then keep editing: the approval stays on its version and is flagged stale.
    const v3 = (
      await post(plain.app, `${root(s)}/architecture/versions/${e.body.version}/edits`, s.cookie, {
        edits: [{ op: "approve_all_proposed" }],
      }).expect(201)
    ).body.version;
    await post(plain.app, `${root(s)}/architecture/versions/${v3}/approve`, s.cookie).expect(201);
    let o = await get(plain.app, `${root(s)}/architecture`, s.cookie).expect(200);
    expect(o.body.approval).toEqual({ version: v3, stale: false, reasons: [] });
    const v4 = (
      await post(plain.app, `${root(s)}/architecture/versions/${v3}/edits`, s.cookie, {
        edits: [{ op: "rename_resource", resourceId: "web_alb", name: "Edge ALB" }],
      }).expect(201)
    ).body.version;
    o = await get(plain.app, `${root(s)}/architecture`, s.cookie).expect(200);
    expect(o.body.approval.stale).toBe(true);
    expect(o.body.approval.reasons[0]).toMatch(new RegExp(`v${v4} has changes that are not approved`));
    await post(plain.app, `${root(s)}/requirements/decisions`, s.cookie, {
      action: "set",
      path: "traffic.expectedUsers",
      value: 90000,
    }).expect(201);
    o = await get(plain.app, `${root(s)}/architecture`, s.cookie).expect(200);
    expect(o.body.approval.reasons.join(" ")).toMatch(/Requirements changed after approval/);

    // Restore v1: a new version with v1's content; nothing is deleted.
    const r = await post(plain.app, `${root(s)}/architecture/versions/${v1}/restore`, s.cookie, {
      rationale: "Start over.",
    }).expect(201);
    const restored = await get(
      plain.app,
      `${root(s)}/architecture/versions/${r.body.version}`,
      s.cookie,
    ).expect(200);
    expect(restored.body).toMatchObject({ source: "restore", parentVersion: v1, status: "draft" });
    expect(restored.body.ir.resources).toEqual(before.body.ir.resources);
    const { db, pool } = testDb();
    const rows = await db
      .select({ v: architectureVersions.version, status: architectureVersions.status })
      .from(architectureVersions)
      .where(eq(architectureVersions.projectId, s.project.id));
    expect(rows.map((x) => x.v).sort((a, b) => a - b)).toEqual(
      Array.from({ length: r.body.version }, (_, i) => i + 1),
    );
    expect(rows.find((x) => x.v === v3)!.status).toBe("approved");
    await pool.end();
  });
});

describe("draw.io import (VIS-05)", () => {
  it("imports supported resources, reports unmapped items, and blocks approval until reviewed", async () => {
    const s = await seedUserWithSession("Importer");
    const res = await post(plain.app, `${root(s)}/architecture/import`, s.cookie, {
      fileName: "shop.drawio",
      xml: DRAWIO,
    }).expect(201);
    expect(res.body.summary.recognized).toHaveLength(7);
    expect(res.body.summary.unmapped.map((u: { label: string }) => u.label)).toContain("CDN");
    expect(res.body.generatable).toBe(false);
    const v = await get(plain.app, `${root(s)}/architecture/versions/${res.body.version}`, s.cookie).expect(
      200,
    );
    expect(v.body).toMatchObject({ source: "import", status: "draft" });
    expect(v.body.summary.import.warnings.length).toBeGreaterThan(0);
    const blocked = await post(
      plain.app,
      `${root(s)}/architecture/versions/${res.body.version}/approve`,
      s.cookie,
    ).expect(400);
    expect(blocked.body.findings.some((f: { ruleId: string }) => f.ruleId === "ARCH-010")).toBe(true);
    const ack = await post(
      plain.app,
      `${root(s)}/architecture/versions/${res.body.version}/edits`,
      s.cookie,
      {
        edits: [
          { op: "approve_all_proposed" },
          ...v.body.ir.assumptions.map((a: { id: string }) => ({
            op: "resolve_annotation",
            annotationId: a.id,
            resolution: "acknowledge",
          })),
        ],
      },
    ).expect(201);
    expect(ack.body.findings.filter((f: { ruleId: string }) => f.ruleId === "ARCH-010")).toEqual([]);
    const o = await get(plain.app, `${root(s)}/architecture`, s.cookie).expect(200);
    expect(o.body.project.stage).toBe("DESIGN");

    const bad = await post(plain.app, `${root(s)}/architecture/import`, s.cookie, {
      fileName: "x.drawio",
      xml: "<mxGraphModel><root/></mxGraphModel>",
    }).expect(400);
    expect(bad.body.code).toBe("import_failed");
    await post(plain.app, `${root(s)}/architecture/import`, s.cookie, {
      fileName: "big.drawio",
      xml: "x".repeat(1_600_000),
    }).expect(400);
  });
});

describe("authorization on designer operations (ORG-02, RBAC-01, OPS-01)", () => {
  it("viewers cannot edit, restore, combine or import; other tenants get 404; foreign origins are blocked", async () => {
    const { s: owner, gen } = await generated("DesOwner");
    const outsider = await seedUserWithSession("DesOutsider");
    const viewer = await seedUserWithSession("DesViewer");
    await addMembership(viewer.user.id, owner.org.id, "VIEWER");
    const v = gen.alternatives[0].version;
    const ops: [string, object][] = [
      [
        `${root(owner)}/architecture/versions/${v}/edits`,
        { edits: [{ op: "move", resourceId: "web_alb", x: 1, y: 1 }] },
      ],
      [`${root(owner)}/architecture/versions/${v}/restore`, {}],
      [`${root(owner)}/architecture/combine`, { base: v, donor: v + 1, take: ["compute"] }],
      [`${root(owner)}/architecture/import`, { fileName: "shop.drawio", xml: DRAWIO }],
    ];
    for (const [url, body] of ops) {
      await post(plain.app, url, viewer.cookie, body).expect(403);
      await post(plain.app, url, outsider.cookie, body).expect(404);
      await http(plain.app)
        .post(url)
        .set("Cookie", owner.cookie)
        .set("Origin", "https://evil.example")
        .send(body)
        .expect(403);
    }
    await get(plain.app, `${root(owner)}/architecture/versions/${v}`, viewer.cookie).expect(200);
    await get(plain.app, `${root(owner)}/architecture/versions/${v}`, outsider.cookie).expect(404);
    await get(plain.app, `${root(owner)}/architecture/compare/${v}/${v + 1}`, outsider.cookie).expect(404);
  });
});
