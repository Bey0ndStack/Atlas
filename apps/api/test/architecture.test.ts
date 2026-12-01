import type { INestApplication } from "@nestjs/common";
import { eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { aiRuns, architectureVersions } from "@atlas/db";
import { loadAiConfig } from "../src/ai/config";
import { FixtureProvider } from "../src/ai/providers/fixture";
import { ProviderRegistry } from "../src/ai/registry";
import { LlmProviderError, type LlmProvider, type LlmRequest } from "../src/ai/types";
import { addMembership, createApp, ORIGIN, seedUserWithSession, testDb } from "./helpers";

/** A second deterministic provider so the reviewer can run on a different provider than the architect. */
class ReviewerFixture implements LlmProvider {
  readonly id = "openai" as const;
  readonly model = "review-fixture";
  readonly requests: LlmRequest[] = [];
  queue: string[] = [];
  async complete(req: LlmRequest) {
    this.requests.push(req);
    const next = this.queue.shift();
    if (!next) throw new LlmProviderError(this.id, "no fixture response queued", false);
    return { text: next, provider: this.id, model: this.model, usage: { inputTokens: 5, outputTokens: 7 } };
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

const NARRATIVE = {
  alternatives: [
    {
      pattern: "ecs_fargate",
      overview: "Managed containers on Fargate behind an ALB with Multi-AZ Postgres.",
      pros: ["No servers to patch"],
      cons: ["Higher per-vCPU price"],
      openQuestions: ["Which container image?"],
      confidence: 0.8,
    },
    {
      pattern: "ec2_autoscaling",
      overview: "EC2 instances in an Auto Scaling group behind an ALB.",
      pros: ["Cheaper at steady load"],
      cons: ["You patch the AMIs"],
      openQuestions: [],
      confidence: 0.7,
    },
  ],
  recommendation: {
    pattern: "ecs_fargate",
    reason: "Least operational effort for a small team at 50k users.",
  },
};
const REVIEW = {
  reviews: [
    {
      pattern: "ecs_fargate",
      concerns: [{ severity: "medium", text: "Set a WAF in front of the ALB." }],
      agreesWithRecommendation: true,
    },
    {
      pattern: "ec2_autoscaling",
      concerns: [{ severity: "high", text: "AMI patching is not automated." }],
      agreesWithRecommendation: false,
    },
  ],
};

let fixture: FixtureProvider;
let reviewer: ReviewerFixture;
let app: INestApplication;
let close: () => Promise<void>;
let noAi: { app: INestApplication; close: () => Promise<void> };
const http = (a = app) => request(a.getHttpServer());

beforeAll(async () => {
  fixture = new FixtureProvider();
  reviewer = new ReviewerFixture();
  ({ app, close } = await createApp({
    registry: new ProviderRegistry(
      loadAiConfig({ ATLAS_AI_ARCHITECTS: "anthropic", ATLAS_AI_REVIEWER: "openai" }),
      [fixture, reviewer],
    ),
  }));
  noAi = await createApp();
});
afterAll(async () => {
  await close();
  await noAi.close();
});
beforeEach(() => {
  fixture.requests.length = 0;
  (fixture as unknown as { queue: unknown[] }).queue.length = 0;
  reviewer.requests.length = 0;
  reviewer.queue.length = 0;
});

type Seed = Awaited<ReturnType<typeof seedUserWithSession>>;
const root = (s: Seed) => `/api/v1/orgs/${s.org.slug}/projects/${s.project.slug}`;
const post = (url: string, cookie: string, body: object = {}, a = app) =>
  http(a).post(url).set("Cookie", cookie).set("Origin", ORIGIN).send(body);

async function readyProject(name: string, overrides: Record<string, unknown> = {}, a = app) {
  const s = await seedUserWithSession(name);
  for (const [path, value] of Object.entries({ ...SHOP, ...overrides })) {
    await post(`${root(s)}/requirements/decisions`, s.cookie, { action: "set", path, value }, a).expect(201);
  }
  return s;
}

describe("requirements approval gate (IR-03)", () => {
  it("refuses alternatives before approval and approval while critical fields are missing", async () => {
    const s = await seedUserWithSession("Gate");
    await post(`${root(s)}/requirements/decisions`, s.cookie, {
      action: "set",
      path: "workload.type",
      value: "api",
    }).expect(201);
    const r1 = await post(`${root(s)}/requirements/approve`, s.cookie).expect(400);
    expect(r1.body.code).toBe("requirements_incomplete");
    const r2 = await post(`${root(s)}/architecture/alternatives`, s.cookie).expect(400);
    expect(r2.body.code).toBe("requirements_not_approved");
  });
});

describe("alternatives without AI (ALT-01, ALT-02, ALT-05)", () => {
  it("generates ranked, explainable alternatives from rules and never defaults to Kubernetes", async () => {
    const s = await readyProject("Rules", {}, noAi.app);
    const appr = await post(`${root(s)}/requirements/approve`, s.cookie, {}, noAi.app).expect(201);
    expect(appr.body.approvedRequirementsRevision).toBe(8);
    const res = await post(`${root(s)}/architecture/alternatives`, s.cookie, {}, noAi.app).expect(201);
    const alts = res.body.alternatives;
    expect(alts.length).toBeGreaterThanOrEqual(2);
    expect(alts[0].pattern).toBe("ecs_fargate");
    expect(alts.map((a: { pattern: string }) => a.pattern)).not.toContain("eks");
    expect(alts[0].score.dimensions.every((d: { reasons: unknown[] }) => Array.isArray(d.reasons))).toBe(
      true,
    );
    expect(alts[0].summary.narrativeSource).toBe("rules");
    expect(res.body.set.agentReport.narrative).toBe("rules");
    expect(res.body.project.stage).toBe("ARCHITECTURE");
    expect(alts[0].findings.some((f: { blocking: boolean }) => f.blocking)).toBe(true); // container image unknown
  });
});

describe("multi-agent narrative (AI-02, AI-04, ALT-02)", () => {
  it("architect and an independent reviewer on a different provider; AI never changes IR or scores", async () => {
    const s = await readyProject("Agents");
    await post(`${root(s)}/requirements/approve`, s.cookie).expect(201);
    fixture.enqueue(NARRATIVE);
    reviewer.queue.push(JSON.stringify(REVIEW));
    const res = await post(`${root(s)}/architecture/alternatives`, s.cookie).expect(201);
    expect(fixture.requests).toHaveLength(1);
    expect(reviewer.requests).toHaveLength(1);
    const report = res.body.set.agentReport;
    expect(report).toMatchObject({
      narrative: "ai",
      architect: { provider: "fixture" },
      review: { provider: "openai", disagreements: ["ec2_autoscaling"] },
    });
    const top = res.body.alternatives[0];
    expect(top.summary).toMatchObject({
      narrativeSource: "ai",
      overview: NARRATIVE.alternatives[0]!.overview,
    });

    // Same IR and scores as the no-AI path.
    const t = await readyProject("AgentsBaseline", {}, noAi.app);
    await post(`${root(t)}/requirements/approve`, t.cookie, {}, noAi.app).expect(201);
    const base = await post(`${root(t)}/architecture/alternatives`, t.cookie, {}, noAi.app).expect(201);
    expect(top.score.total).toBe(base.body.alternatives[0].score.total);
    const v = await http()
      .get(`${root(s)}/architecture/versions/${top.version}`)
      .set("Cookie", s.cookie)
      .expect(200);
    const vb = await http(noAi.app)
      .get(`${root(t)}/architecture/versions/${base.body.alternatives[0].version}`)
      .set("Cookie", t.cookie)
      .expect(200);
    expect(v.body.ir.resources.map((r: { id: string }) => r.id)).toEqual(
      vb.body.ir.resources.map((r: { id: string }) => r.id),
    );

    const { db, pool } = testDb();
    const runs = await db.select().from(aiRuns).where(eq(aiRuns.projectId, s.project.id));
    expect(runs.map((r) => `${r.role}:${r.provider}`).sort()).toEqual([
      "architect:fixture",
      "reviewer:openai",
    ]);
    await pool.end();
  });

  it("falls back to rule-based text when the architect fails, without blocking", async () => {
    const s = await readyProject("AgentFail");
    await post(`${root(s)}/requirements/approve`, s.cookie).expect(201);
    fixture.enqueue("not json", "still not json", "nope");
    const res = await post(`${root(s)}/architecture/alternatives`, s.cookie).expect(201);
    expect(res.body.set.agentReport.narrative).toBe("rules");
    expect(res.body.set.agentReport.architectError).toBeTruthy();
    expect(res.body.alternatives.length).toBeGreaterThanOrEqual(2);
  });
});

describe("decisions, rescoring and versions (ALT-03, ALT-04, IR-02, IR-04, IR-05)", () => {
  it("full workflow: rescore, reject persists, select, edit → new version, approve values, approve", async () => {
    const s = await readyProject("Flow", {}, noAi.app);
    const a = noAi.app;
    await post(`${root(s)}/requirements/approve`, s.cookie, {}, a).expect(201);
    const gen = await post(`${root(s)}/architecture/alternatives`, s.cookie, {}, a).expect(201);
    const [first, second] = gen.body.alternatives as { version: number; pattern: string }[];

    // Priorities re-rank deterministically: cost-heavy weights favour EC2.
    const rs = await post(
      `${root(s)}/architecture/rescore`,
      s.cookie,
      { priorities: { cost: 5, operational_simplicity: 0 } },
      a,
    ).expect(201);
    expect(rs.body.alternatives[0].pattern).toBe("ec2_autoscaling");
    await post(`${root(s)}/architecture/rescore`, s.cookie, { priorities: { cost: 9 } }, a).expect(400);

    // Reject needs a reason, and stays rejected on regeneration.
    await post(
      `${root(s)}/architecture/versions/${second!.version}/decisions`,
      s.cookie,
      { action: "reject" },
      a,
    ).expect(400);
    await post(
      `${root(s)}/architecture/versions/${second!.version}/decisions`,
      s.cookie,
      { action: "reject", rationale: "We will not patch AMIs." },
      a,
    ).expect(201);
    const regen = await post(`${root(s)}/architecture/alternatives`, s.cookie, {}, a).expect(201);
    expect(regen.body.alternatives.map((x: { pattern: string }) => x.pattern)).not.toContain(second!.pattern);
    expect(regen.body.set.agentReport.excludedRejected).toContain(second!.pattern);
    await post(
      `${root(s)}/architecture/versions/${second!.version}/decisions`,
      s.cookie,
      { action: "select" },
      a,
    ).expect(400);

    // Reconsider brings it back.
    await post(
      `${root(s)}/architecture/versions/${second!.version}/decisions`,
      s.cookie,
      { action: "reconsider", rationale: "Ops team grew." },
      a,
    ).expect(201);

    // Select → DESIGN stage.
    const sel = await post(
      `${root(s)}/architecture/versions/${first!.version}/decisions`,
      s.cookie,
      { action: "select", rationale: "Lowest ops effort." },
      a,
    ).expect(201);
    expect(sel.body.project.stage).toBe("DESIGN");

    // Approving with blocking findings fails.
    const blocked = await post(
      `${root(s)}/architecture/versions/${first!.version}/approve`,
      s.cookie,
      {},
      a,
    ).expect(400);
    expect(blocked.body.code).toBe("blocking_findings");

    // Invalid edits are rejected with a clear message.
    const bad = await post(
      `${root(s)}/architecture/versions/${first!.version}/edits`,
      s.cookie,
      { edits: [{ op: "add_relationship", type: "routes_to", from: "app_db", to: "web_alb" }] },
      a,
    ).expect(400);
    expect(bad.body.code).toBe("invalid_edit");

    const e1 = await post(
      `${root(s)}/architecture/versions/${first!.version}/edits`,
      s.cookie,
      {
        edits: [
          {
            op: "set_property",
            resourceId: "app_task",
            key: "container_image",
            value: "123456789012.dkr.ecr.eu-west-1.amazonaws.com/shop:1.0.0",
          },
          { op: "set_property", resourceId: "app_task", key: "container_port", value: 8080 },
        ],
        rationale: "Image from CI.",
      },
      a,
    ).expect(201);
    expect(e1.body.generatable).toBe(false); // proposed values still need approval
    const e2 = await post(
      `${root(s)}/architecture/versions/${e1.body.version}/edits`,
      s.cookie,
      { edits: [{ op: "approve_all_proposed" }] },
      a,
    ).expect(201);
    expect(e2.body).toMatchObject({ generatable: true, findings: [] });

    const diff = await http(a)
      .get(`${root(s)}/architecture/compare/${first!.version}/${e2.body.version}`)
      .set("Cookie", s.cookie)
      .expect(200);
    expect(
      diff.body.diff.changed
        .find((c: { id: string }) => c.id === "app_task")
        .properties.map((p: { key: string }) => p.key),
    ).toEqual(expect.arrayContaining(["container_image", "container_port"]));

    const ap = await post(
      `${root(s)}/architecture/versions/${e2.body.version}/approve`,
      s.cookie,
      { rationale: "Ready." },
      a,
    ).expect(201);
    expect(ap.body.working).toMatchObject({ version: e2.body.version, status: "approved" });
    // Approval completes architecture validation; no Terraform exists yet, so the project never claims the
    // generation stage (M5.1).
    expect(ap.body.project.stage).toBe("VALIDATION");
    expect(ap.body.project.stage).not.toBe("GENERATION");

    // A later approval supersedes, never silently overwrites: the earlier version is kept as superseded.
    const e3 = await post(
      `${root(s)}/architecture/versions/${e2.body.version}/edits`,
      s.cookie,
      { edits: [{ op: "rename_resource", resourceId: "web_alb", name: "Public ALB" }] },
      a,
    ).expect(201);
    await post(`${root(s)}/architecture/versions/${e3.body.version}/approve`, s.cookie, {}, a).expect(201);
    const { db, pool } = testDb();
    const rows = await db
      .select({ version: architectureVersions.version, status: architectureVersions.status })
      .from(architectureVersions)
      .where(eq(architectureVersions.projectId, s.project.id));
    expect(rows.find((r) => r.version === e2.body.version)!.status).toBe("superseded");
    expect(rows.filter((r) => r.status === "approved")).toHaveLength(1);
    await pool.end();

    // Decision log keeps every step with rationale and actor; comments attach to decisions.
    const log = await http(a)
      .get(`${root(s)}/architecture/decisions`)
      .set("Cookie", s.cookie)
      .expect(200);
    const kinds = log.body.decisions.map((d: { kind: string }) => d.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "approve_requirements",
        "generate",
        "rescore",
        "reject",
        "reconsider",
        "select",
        "edit",
        "approve_values",
        "approve",
      ]),
    );
    const rej = log.body.decisions.find((d: { kind: string }) => d.kind === "reject");
    expect(rej).toMatchObject({ rationale: "We will not patch AMIs.", actorName: "Flow" });
    await post(
      `${root(s)}/architecture/decisions/${rej.id}/comments`,
      s.cookie,
      { body: "Agreed with the platform team." },
      a,
    ).expect(201);
    const log2 = await http(a)
      .get(`${root(s)}/architecture/decisions`)
      .set("Cookie", s.cookie)
      .expect(200);
    expect(log2.body.decisions.find((d: { id: string }) => d.id === rej.id).comments[0].body).toMatch(
      /platform team/,
    );
  });

  it("recommends EKS only when the team asks for Kubernetes", async () => {
    const s = await readyProject("K8s", { "preferences.teamOpsMaturity": "high" }, noAi.app);
    await post(`${root(s)}/requirements/approve`, s.cookie, {}, noAi.app).expect(201);
    const res = await post(`${root(s)}/architecture/alternatives`, s.cookie, {}, noAi.app).expect(201);
    expect(res.body.alternatives.map((x: { pattern: string }) => x.pattern)).toContain("eks");
  });

  it("flags approved requirements as stale after later changes", async () => {
    const s = await readyProject("Stale", {}, noAi.app);
    await post(`${root(s)}/requirements/approve`, s.cookie, {}, noAi.app).expect(201);
    await post(
      `${root(s)}/requirements/decisions`,
      s.cookie,
      { action: "set", path: "traffic.expectedUsers", value: 500000 },
      noAi.app,
    ).expect(201);
    const o = await http(noAi.app)
      .get(`${root(s)}/architecture`)
      .set("Cookie", s.cookie)
      .expect(200);
    expect(o.body.requirements).toMatchObject({ approvedRevision: 8, latestRevision: 9, stale: true });
  });
});

describe("authorization and CSRF on architecture routes (ORG-02, RBAC-01, OPS-01)", () => {
  it("other tenants get 404; viewers read and comment but cannot decide; foreign origins blocked", async () => {
    const owner = await readyProject("ArchOwner", {}, noAi.app);
    const outsider = await seedUserWithSession("ArchOutsider");
    const viewer = await seedUserWithSession("ArchViewer");
    await addMembership(viewer.user.id, owner.org.id, "VIEWER");
    const a = noAi.app;
    await post(`${root(owner)}/requirements/approve`, owner.cookie, {}, a).expect(201);
    const gen = await post(`${root(owner)}/architecture/alternatives`, owner.cookie, {}, a).expect(201);
    const v = gen.body.alternatives[0].version;

    await http(a)
      .get(`${root(owner)}/architecture`)
      .set("Cookie", outsider.cookie)
      .expect(404);
    await http(a)
      .get(`${root(owner)}/architecture/versions/${v}`)
      .set("Cookie", outsider.cookie)
      .expect(404);
    await post(
      `${root(owner)}/architecture/versions/${v}/decisions`,
      outsider.cookie,
      { action: "select" },
      a,
    ).expect(404);

    await http(a)
      .get(`${root(owner)}/architecture`)
      .set("Cookie", viewer.cookie)
      .expect(200);
    await post(
      `${root(owner)}/architecture/versions/${v}/decisions`,
      viewer.cookie,
      { action: "select" },
      a,
    ).expect(403);
    await post(`${root(owner)}/architecture/alternatives`, viewer.cookie, {}, a).expect(403);
    await post(`${root(owner)}/requirements/approve`, viewer.cookie, {}, a).expect(403);

    await http(a)
      .post(`${root(owner)}/architecture/alternatives`)
      .set("Cookie", owner.cookie)
      .set("Origin", "https://evil.example")
      .send({})
      .expect(403);
    await http(a)
      .get(`${root(owner)}/architecture/versions/9999`)
      .set("Cookie", owner.cookie)
      .expect(404);
  });
});
