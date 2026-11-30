import { describe, expect, it } from "vitest";
import { validateArchitecture } from "../ir/validate";
import type { RequirementsIR } from "../ir/requirements-ir";
import { applyUserDecision, emptyRequirements } from "../requirements/engine";
import {
  AlternativesBlockedError,
  applyNarrative,
  eligiblePatterns,
  generateAlternatives,
} from "./alternatives";
import { buildPattern, PATTERN_IDS } from "./patterns";
import { rankPatterns, scorePattern } from "./scoring";
import { requirementFacts } from "../rules/types";

type Values = Record<string, unknown>;
const PRD: Values = {
  "workload.type": "web_application",
  "cloud.regions": ["eu-west-1"],
  "traffic.expectedUsers": 50000,
  "availability.target": "high",
  "data.classification": "confidential",
  "data.stores": ["relational", "object"],
  "security.publicExposure": "internet_facing",
  "budget.priority": "balanced",
  "preferences.compute": "containers",
};
function reqs(values: Values = PRD): RequirementsIR {
  let ir = emptyRequirements("p1");
  let rev = 1;
  for (const [path, value] of Object.entries(values))
    ir = applyUserDecision(
      ir,
      { action: "set", path, value } as never,
      "u1",
      new Date("2026-11-30T00:00:00Z"),
      rev++,
    );
  return ir;
}
const gen = (values?: Values, priorities = {}) =>
  generateAlternatives({
    requirements: reqs(values),
    requirementsRevision: 9,
    projectId: "p1",
    firstVersion: 1,
    priorities,
  });

describe("pattern library", () => {
  it.each(PATTERN_IDS)("%s produces schema-valid IR with only expected open items", (pattern) => {
    const ir = buildPattern(pattern, {
      requirements: reqs(),
      requirementsRevision: 9,
      projectId: "p1",
      version: 1,
    });
    const res = validateArchitecture(ir, { requirements: requirementFacts(reqs()) });
    expect(res.valid).toBe(true);
    const rules = new Set(res.findings.map((f) => f.ruleId));
    for (const r of rules) expect(["ARCH-006", "ARCH-008"]).toContain(r); // nothing structural, no public DB
    expect(res.generatable).toBe(false); // needs the user's image and approvals
  });

  it("records the user's region as specified and never marks anything approved", () => {
    const ir = buildPattern("ecs_fargate", {
      requirements: reqs(),
      requirementsRevision: 9,
      projectId: "p1",
      version: 1,
    });
    expect(ir.provider.region).toMatchObject({ value: "eu-west-1", provenance: { state: "specified" } });
    const states = ir.resources.flatMap((r) => Object.values(r.properties).map((t) => t.provenance.state));
    expect(states).not.toContain("approved");
    expect(states).not.toContain("specified");
    const task = ir.resources.find((r) => r.id === "app_task")!;
    expect(task.properties.container_image!.provenance.state).toBe("unknown"); // never invented
  });

  it("applies availability and exposure rules", () => {
    const be = buildPattern("ecs_fargate", {
      requirements: reqs({
        ...PRD,
        "availability.target": "best_effort",
        "security.publicExposure": "internal_only",
      }),
      requirementsRevision: 1,
      projectId: "p",
      version: 1,
    });
    expect(be.resources.filter((r) => r.kind === "aws.nat_gateway")).toHaveLength(1);
    expect(be.resources.find((r) => r.id === "app_db")!.properties.multi_az!.value).toBe(false);
    expect(be.resources.find((r) => r.id === "web_alb")!.properties.scheme!.value).toBe("internal");
    const mc = buildPattern("ecs_fargate", {
      requirements: reqs({ ...PRD, "availability.target": "mission_critical" }),
      requirementsRevision: 1,
      projectId: "p",
      version: 1,
    });
    expect(mc.resources.filter((r) => r.kind === "aws.subnet")).toHaveLength(6);
    expect(mc.resources.filter((r) => r.kind === "aws.nat_gateway")).toHaveLength(3);
    expect(mc.resources.find((r) => r.id === "app_db")!.properties.backup_retention_days!.value).toBe(30);
    const s3 = buildPattern("ec2_autoscaling", {
      requirements: reqs(),
      requirementsRevision: 1,
      projectId: "p",
      version: 1,
    }).resources.find((r) => r.id === "app_assets")!;
    expect(s3.properties.encryption!.value).toBe("SSE-KMS");
  });
});

describe("scoring (ALT-03)", () => {
  it("explains every score with rules", () => {
    const s = scorePattern("eks", reqs({ ...PRD, "traffic.expectedUsers": 5000 }));
    const cost = s.dimensions.find((d) => d.dimension === "cost")!;
    expect(cost.reasons.map((r) => r.rule)).toEqual(["BASE-eks", "R-COST-1"]);
    expect(cost.score).toBe(cost.base - 1);
  });

  it("never recommends Kubernetes by default (R-K8S-1)", () => {
    expect(gen()[0]!.pattern).not.toBe("eks");
    const eks = scorePattern("eks", reqs(), { flexibility: 5, scalability: 5 });
    expect(eks.total).toBeLessThanOrEqual(2.5);
    expect(eks.flags[0]).toMatch(/R-K8S-1/);
  });

  it("only proposes EKS when the team reports high operations maturity", () => {
    expect(gen().map((a) => a.pattern)).not.toContain("eks");
    expect(eligiblePatterns(reqs()).notes.join(" ")).toMatch(/not proposed/);
    expect(gen({ ...PRD, "preferences.teamOpsMaturity": "high" }).map((a) => a.pattern)).toContain("eks");
  });

  it("lets Kubernetes win when the team is mature and priorities favour it", () => {
    const ranked = rankPatterns(
      [...PATTERN_IDS],
      reqs({ ...PRD, "preferences.teamOpsMaturity": "high", "traffic.expectedUsers": 2_000_000 }),
      { flexibility: 5, scalability: 5, cost: 0 },
    );
    expect(ranked[0]!.pattern).toBe("eks");
  });

  it("re-ranks deterministically with user priorities", () => {
    const big = { ...PRD, "traffic.expectedUsers": 1_000_000, "budget.priority": "minimize_cost" };
    expect(gen(big)[0]!.pattern).toBe("ec2_autoscaling");
    expect(gen(big, { operational_simplicity: 5, cost: 0 })[0]!.pattern).toBe("ecs_fargate");
    expect(gen(big)).toEqual(gen(big));
  });
});

describe("generateAlternatives (ALT-01, ALT-02)", () => {
  it("produces 2–3 ranked alternatives with complete summaries and consecutive versions", () => {
    const alts = gen();
    expect(alts.length).toBeGreaterThanOrEqual(2);
    expect(alts.map((a) => a.ir.version)).toEqual(alts.map((_, i) => i + 1));
    for (const a of alts) {
      expect(a.summary.pros.length).toBeGreaterThan(0);
      expect(a.summary.cons.length).toBeGreaterThan(0);
      expect(a.summary.security.length).toBeGreaterThan(0);
      expect(a.summary.costAssumptions.length).toBeGreaterThan(0);
      // Container patterns need the user's image; EKS workloads are deployed outside Terraform in V1.
      expect(a.summary.openQuestions.join(" ")).toMatch(
        a.pattern === "eks" ? /outside this Terraform|operational maturity/ : /container_image/,
      );
      expect(a.summary.confidence).toBeGreaterThan(0);
    }
  });

  it("refuses to run with unresolved critical requirements", () => {
    const { "cloud.regions": _omit, ...partial } = PRD;
    expect(() => gen(partial)).toThrow(AlternativesBlockedError);
  });

  it("honours compute preference and rejected values", () => {
    expect(eligiblePatterns(reqs({ ...PRD, "preferences.compute": "virtual_machines" })).patterns[0]).toBe(
      "ec2_autoscaling",
    );
    let ir = reqs();
    ir = applyUserDecision(ir, { action: "reject", path: "preferences.compute" }, "u1", new Date(), 99);
    expect(eligiblePatterns(ir).notes.join(" ")).toMatch(/rejected containers/);
  });

  it("AI narrative changes text only, never IR, scores or findings", () => {
    const alts = gen();
    const merged = applyNarrative(alts, {
      alternatives: [
        {
          pattern: alts[0]!.pattern,
          overview: "An AI-written overview of this option.",
          pros: ["p"],
          cons: ["c"],
          openQuestions: ["q?"],
          confidence: 0.6,
        },
      ],
      recommendation: { pattern: alts[0]!.pattern, reason: "Because it is the simplest to operate." },
    });
    expect(merged[0]!.ir).toEqual(alts[0]!.ir);
    expect(merged[0]!.score).toEqual(alts[0]!.score);
    expect(merged[0]!.findings).toEqual(alts[0]!.findings);
    expect(merged[0]!.summary).toMatchObject({
      overview: "An AI-written overview of this option.",
      narrativeSource: "ai",
      confidence: 0.6,
    });
  });
});
