import { describe, expect, it } from "vitest";
import { applyArchitectureEdits } from "../architecture/edits";
import type { ArchitectureIR } from "../ir/architecture-ir";
import { architectureIrSchema } from "../ir/architecture-ir";
import { exampleArchitecture } from "../ir/examples";
import { validateArchitecture } from "../ir/validate";
import { describeRules, getRule, RULES } from "./registry";
import type { RequirementFacts } from "./types";

const FACTS: RequirementFacts = {
  availability: "high",
  exposure: "internet_facing",
  classification: "internal",
};
const base = () => architectureIrSchema.parse(exampleArchitecture());
function mutate(fn: (ir: ArchitectureIR) => void): ArchitectureIR {
  const ir = base();
  fn(ir);
  return ir;
}
const res = (ir: ArchitectureIR) => ir.resources;
const r = (ir: ArchitectureIR, id: string) => res(ir).find((x) => x.id === id)!;
const set = (ir: ArchitectureIR, id: string, key: string, value: string | number | boolean) => {
  r(ir, id).properties[key] = {
    value,
    provenance: { state: "specified", source: { kind: "user" }, evidence: [], revision: 1 },
  };
};
const findings = (ir: ArchitectureIR, facts: RequirementFacts = FACTS) =>
  validateArchitecture(ir, { requirements: facts }).findings;
const of = (ir: ArchitectureIR, ruleId: string, facts?: RequirementFacts) =>
  findings(ir, facts).filter((f) => f.ruleId === ruleId);
const rel = (
  ir: ArchitectureIR,
  id: string,
  type: ArchitectureIR["relationships"][number]["type"],
  from: string,
  to: string,
) =>
  ir.relationships.push({
    id,
    type,
    from,
    to,
    provenance: { state: "specified", source: { kind: "user" }, evidence: [], revision: 1 },
  });
const removeRel = (ir: ArchitectureIR, id: string) =>
  (ir.relationships = ir.relationships.filter((x) => x.id !== id));
const addRes = (
  ir: ArchitectureIR,
  id: string,
  kind: ArchitectureIR["resources"][number]["kind"],
  parentId?: string,
) =>
  ir.resources.push({
    id,
    kind,
    name: id,
    ...(parentId ? { parentId } : {}),
    properties: {},
    provenance: { state: "specified", source: { kind: "user" }, evidence: [], revision: 1 },
  });

describe("rule registry (RULE-01)", () => {
  it("registers every rule once with complete metadata", () => {
    const ids = RULES.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(
      expect.arrayContaining([
        "ARCH-000",
        "ARCH-010",
        "SEC-001",
        "SEC-002",
        "SEC-003",
        "SEC-004",
        "SEC-005",
        "SEC-006",
        "SEC-007",
        "SEC-008",
        "NET-001",
        "NET-002",
        "NET-003",
        "NET-004",
        "NET-005",
        "NET-006",
        "AV-001",
        "AV-002",
        "AV-003",
        "AV-004",
        "DEP-001",
      ]),
    );
    for (const rule of describeRules()) {
      expect(rule.id).toMatch(/^[A-Z]+-\d{3}$/);
      expect(rule.version).toBeGreaterThan(0);
      expect(
        rule.name && rule.description && rule.remediation && rule.requiredEvidence && rule.knowledgeQuery,
      ).toBeTruthy();
      expect(["critical", "high", "medium", "low", "info"]).toContain(rule.severity);
      expect(rule.references.length).toBeGreaterThan(0);
      expect("evaluate" in rule).toBe(false);
    }
    expect(getRule("SEC-002")!.canDisable).toBe(true);
    expect(getRule("ARCH-004")!.canDisable).toBe(false);
  });

  it("findings carry rule version, category, assessment, references and override state", () => {
    const ir = mutate((x) => set(x, "app_db", "storage_encrypted", false));
    const f = of(ir, "SEC-005")[0]!;
    expect(f).toMatchObject({
      id: "SEC-005:app_db",
      ruleVersion: 1,
      category: "security",
      assessment: "violation",
      severity: "high",
      blocking: true,
      overridable: true,
      override: null,
      resourceIds: ["app_db"],
    });
    expect(f.evidence).toBe("storage_encrypted = false.");
    expect(f.references.map((x) => x.publisher)).toContain("AWS");
  });

  it("the reference architecture passes every rule and validation is deterministic", () => {
    expect(findings(base())).toEqual([]);
    const ir = mutate((x) => set(x, "web_alb", "listener_protocol", "HTTP"));
    expect(findings(ir)).toEqual(findings(ir));
  });

  it("disabled policy rules are skipped; structural rules cannot be disabled", () => {
    const ir = mutate((x) => {
      set(x, "app_db", "storage_encrypted", false);
      x.resources.find((y) => y.id === "nat_a")!.parentId = "main_vpc";
    });
    const v = validateArchitecture(ir, { requirements: FACTS, disabledRules: ["SEC-005", "ARCH-004"] });
    expect(v.findings.some((f) => f.ruleId === "SEC-005")).toBe(false);
    expect(v.findings.some((f) => f.ruleId === "ARCH-004")).toBe(true);
  });
});

describe("security rules", () => {
  it("SEC-002 public bucket — violation when public, critical and not overridable for confidential data", () => {
    const ir = mutate((x) => {
      addRes(x, "assets", "aws.s3_bucket");
      set(x, "assets", "block_public_access", true);
      set(x, "assets", "encryption", "SSE-S3");
      set(x, "assets", "versioning", true);
    });
    expect(of(ir, "SEC-002")).toEqual([]);
    set(ir, "assets", "block_public_access", false);
    expect(of(ir, "SEC-002")[0]).toMatchObject({ severity: "high", blocking: true, overridable: true });
    expect(of(ir, "SEC-002", { ...FACTS, classification: "confidential" })[0]).toMatchObject({
      severity: "critical",
      overridable: false,
    });
  });

  it("SEC-003 unrestricted inbound — allows public HTTPS to an internet-facing ALB, flags anything else", () => {
    const ir = mutate((x) => {
      addRes(x, "alb_sg", "aws.security_group", "main_vpc");
      set(x, "alb_sg", "description", "lb");
      set(x, "alb_sg", "ingress_cidr_blocks", "0.0.0.0/0");
      set(x, "alb_sg", "ingress_ports", "443");
      rel(x, "alb-sg", "secured_by", "web_alb", "alb_sg");
    });
    expect(of(ir, "SEC-003")).toEqual([]);
    set(ir, "alb_sg", "ingress_ports", "443,22");
    expect(of(ir, "SEC-003")[0]).toMatchObject({
      severity: "critical",
      overridable: false,
      evidence: expect.stringContaining("ingress_ports = 443, 22"),
    });
    set(ir, "alb_sg", "ingress_ports", "443");
    expect(of(ir, "SEC-003", { ...FACTS, exposure: "internal_only" })[0]).toMatchObject({ severity: "high" });
    r(ir, "alb_sg").properties.ingress_ports = {
      provenance: { state: "unknown", source: { kind: "user" }, evidence: [], revision: 1 },
    };
    expect(of(ir, "SEC-003")[0]).toMatchObject({ assessment: "insufficient_information", blocking: false });
  });

  it("SEC-004 IAM wildcards and administrator policies", () => {
    const ir = mutate((x) => {
      addRes(x, "role", "aws.iam_role");
      set(x, "role", "trusted_service", "ecs-tasks.amazonaws.com");
      set(x, "role", "policy_actions", "s3:GetObject, logs:PutLogEvents");
    });
    expect(of(ir, "SEC-004")).toEqual([]);
    set(ir, "role", "policy_actions", "s3:*");
    set(ir, "role", "managed_policy_arns", "arn:aws:iam::aws:policy/AdministratorAccess");
    const hits = of(ir, "SEC-004");
    expect(hits.map((h) => [h.id, h.severity])).toEqual([
      ["SEC-004:role:managed", "critical"],
      ["SEC-004:role:actions", "high"],
    ]);
  });

  it("SEC-005 encryption at rest and SEC-006 encryption in transit depend on data classification", () => {
    const ir = mutate((x) => set(x, "app_db", "storage_encrypted", false));
    expect(of(ir, "SEC-005", { ...FACTS, classification: "regulated" })[0]).toMatchObject({
      severity: "critical",
      overridable: false,
    });
    const http = mutate((x) => set(x, "web_alb", "listener_protocol", "HTTP"));
    expect(of(http, "SEC-006")[0]).toMatchObject({
      assessment: "recommendation",
      blocking: false,
      severity: "medium",
    });
    expect(of(http, "SEC-006", { ...FACTS, classification: "confidential" })[0]).toMatchObject({
      assessment: "violation",
      blocking: true,
    });
    const unknown = mutate((x) => delete r(x, "web_alb").properties.listener_protocol);
    expect(of(unknown, "SEC-006")[0]).toMatchObject({
      assessment: "insufficient_information",
      severity: "info",
    });
  });

  it("SEC-007 public exposure contradicts an internal-only requirement; unknown requirement is reported as such", () => {
    expect(of(base(), "SEC-007", { ...FACTS, exposure: "internal_only" })[0]).toMatchObject({
      blocking: true,
      evidence: expect.stringContaining("internal_only"),
    });
    expect(of(base(), "SEC-007", { ...FACTS, exposure: undefined })[0]).toMatchObject({
      assessment: "insufficient_information",
      blocking: false,
    });
    expect(of(base(), "SEC-007")).toEqual([]);
  });
});

describe("network rules", () => {
  it("SEC-008 secure defaults: ECR scanning and immutable tags, private EKS API unless exposure is internal-only", () => {
    const repo = (scan: boolean, tags: string) =>
      mutate((ir) => {
        addRes(ir, "images", "aws.ecr_repository");
        set(ir, "images", "scan_on_push", scan);
        set(ir, "images", "image_tag_mutability", tags);
      });
    expect(of(repo(true, "IMMUTABLE"), "SEC-008")).toEqual([]);
    const bad = of(repo(false, "MUTABLE"), "SEC-008");
    expect(bad.map((f) => f.evidence).sort()).toEqual([
      "image_tag_mutability = MUTABLE.",
      "scan_on_push = false.",
    ]);
    expect(bad.every((f) => f.assessment === "recommendation" && f.resourceIds[0] === "images")).toBe(true);
    const eks = (open: boolean) =>
      mutate((ir) => {
        addRes(ir, "k8s", "aws.eks_cluster", "main_vpc");
        set(ir, "k8s", "endpoint_public_access", open);
      });
    expect(of(eks(false), "SEC-008")).toEqual([]);
    const pub = of(eks(true), "SEC-008");
    expect(pub).toHaveLength(1);
    expect(pub[0]).toMatchObject({ severity: "medium", resourceIds: ["k8s"] });
    // An internal-only system already reports exposure through SEC-007; SEC-008 does not double-report it.
    expect(of(eks(true), "SEC-008", { ...FACTS, exposure: "internal_only" })).toEqual([]);
  });

  it("NET-001 public subnet without IGW route; private subnet with IGW route", () => {
    const noRoute = mutate((x) => removeRel(x, "public_rt_b"));
    expect(of(noRoute, "NET-001").map((f) => f.id)).toEqual(["NET-001:public_b"]);
    const leaky = mutate((x) => rel(x, "leak", "associated_with", "public_rt", "private_a"));
    expect(of(leaky, "NET-001")[0]).toMatchObject({
      id: "NET-001:private_a",
      message: expect.stringContaining("routes directly to the internet"),
    });
  });

  it("NET-002 NAT gateway placement and NET-003 gateway wiring", () => {
    const ir = mutate((x) => (r(x, "nat_b").parentId = "private_b"));
    expect(of(ir, "NET-002")[0]).toMatchObject({ id: "NET-002:nat_b", blocking: true });
    const noIgw = mutate((x) => {
      x.resources = x.resources.filter((y) => y.id !== "igw");
      removeRel(x, "public_rt_igw");
    });
    expect(of(noIgw, "NET-003")[0]).toMatchObject({ id: "NET-003:main_vpc" });
    const unused = mutate((x) => removeRel(x, "private_rt_b_nat"));
    expect(of(unused, "NET-003")[0]).toMatchObject({
      id: "NET-003:nat_b",
      assessment: "recommendation",
      blocking: false,
    });
  });

  it("NET-004 load balancer needs two AZs and public subnets when internet-facing", () => {
    const oneAz = mutate((x) => removeRel(x, "alb_subnet_b"));
    expect(of(oneAz, "NET-004")[0]).toMatchObject({ id: "NET-004:web_alb:az", blocking: true });
    const privateAlb = mutate((x) => {
      removeRel(x, "alb_subnet");
      rel(x, "alb-private", "uses", "web_alb", "private_a");
    });
    expect(of(privateAlb, "NET-004").map((f) => f.id)).toEqual(["NET-004:web_alb:tier"]);
  });

  it("NET-005 compute in public subnets and NET-006 private egress", () => {
    const pub = mutate((x) => rel(x, "svc-pub", "uses", "app_service", "public_a"));
    expect(of(pub, "NET-005")[0]).toMatchObject({ severity: "medium", overridable: true });
    expect(of(pub, "NET-005", { ...FACTS, classification: "regulated" })[0]).toMatchObject({
      severity: "high",
      overridable: false,
    });
    const noEgress = mutate((x) => removeRel(x, "private_rt_a_nat"));
    expect(of(noEgress, "NET-006").map((f) => f.id)).toEqual(["NET-006:private_a"]);
  });
});

describe("availability rules", () => {
  it("AV-001 single-AZ only matters when availability is high", () => {
    const single = mutate((x) => {
      removeRel(x, "service_subnet_b");
    });
    expect(of(single, "AV-001")[0]).toMatchObject({ id: "AV-001:app_service", blocking: true });
    expect(of(single, "AV-001", { ...FACTS, availability: "best_effort" })).toEqual([]);
    expect(
      of(base(), "AV-001", { ...FACTS, availability: "mission_critical" }).map((f) => f.assessment),
    ).toEqual(["recommendation"]);
  });

  it("AV-002 Multi-AZ database, AV-003 single copy, AV-004 zonal NAT, DEP-001 dependencies", () => {
    const ir = mutate((x) => {
      set(x, "app_db", "multi_az", false);
      set(x, "app_service", "desired_count", 1);
    });
    expect(of(ir, "AV-002")[0]).toMatchObject({
      blocking: true,
      evidence: "multi_az = false; availability.target = high.",
    });
    expect(of(ir, "AV-002", {})[0]).toMatchObject({ assessment: "recommendation", blocking: false });
    expect(of(ir, "AV-003")[0]).toMatchObject({ id: "AV-003:app_service", blocking: true });
    const oneNat = mutate((x) => {
      x.resources = x.resources.filter((y) => y.id !== "nat_b");
      removeRel(x, "private_rt_b_nat");
      rel(x, "b-via-a", "routes_via", "private_rt_b", "nat_a");
    });
    expect(of(oneNat, "AV-004")[0]).toMatchObject({ assessment: "recommendation", blocking: false });
    const orphan = mutate((x) => removeRel(x, "service_task"));
    expect(of(orphan, "DEP-001")[0]).toMatchObject({
      id: "DEP-001:app_service:task_definition",
      blocking: true,
    });
  });
});

describe("overrides (FIND-03)", () => {
  const ctx = (version: number) => ({
    userId: "u1",
    at: new Date("2026-11-30T12:00:00Z"),
    version,
    validation: { requirements: FACTS },
  });

  it("an override needs a reason, unblocks the finding, and goes stale when the evidence changes", () => {
    const ir = mutate((x) => set(x, "app_db", "multi_az", false));
    expect(validateArchitecture(ir, { requirements: FACTS }).generatable).toBe(false);
    expect(() =>
      applyArchitectureEdits(
        ir,
        [{ op: "override_finding", findingId: "AV-002:app_db:multi_az", reason: "short" } as never],
        ctx(2),
      ),
    ).toThrow();
    const { ir: v2 } = applyArchitectureEdits(
      ir,
      [
        {
          op: "override_finding",
          findingId: "AV-002:app_db:multi_az",
          reason: "Single-AZ is accepted for the pilot phase; owner signed off.",
        },
      ],
      ctx(2),
    );
    const after = validateArchitecture(v2, { requirements: FACTS });
    expect(after.generatable).toBe(true);
    expect(after.findings[0]).toMatchObject({
      id: "AV-002:app_db:multi_az",
      blocking: false,
      override: { state: "active", by: "u1" },
    });
    // The architecture itself was not changed to "resolve" the finding.
    expect(r(v2, "app_db").properties.multi_az!.value).toBe(false);
    // Different requirement evidence → the override no longer applies.
    const stale = validateArchitecture(v2, {
      requirements: { ...FACTS, availability: "mission_critical" },
    }).findings.find((f) => f.ruleId === "AV-002")!;
    expect(stale).toMatchObject({ blocking: true, override: { state: "stale" } });
    const { ir: v3 } = applyArchitectureEdits(
      v2,
      [{ op: "revoke_override", findingId: "AV-002:app_db:multi_az" }],
      ctx(3),
    );
    expect(validateArchitecture(v3, { requirements: FACTS }).generatable).toBe(false);
  });

  it("non-overridable findings cannot be overridden", () => {
    const ir = mutate((x) => (r(x, "nat_b").parentId = "private_b"));
    expect(() =>
      applyArchitectureEdits(
        ir,
        [{ op: "override_finding", findingId: "NET-002:nat_b", reason: "We know what we are doing here." }],
        ctx(2),
      ),
    ).toThrow(/cannot be overridden/);
  });

  it("revalidation after a change: fixing the cause removes the finding", () => {
    const ir = mutate((x) => set(x, "app_db", "storage_encrypted", false));
    expect(of(ir, "SEC-005")).toHaveLength(1);
    const { ir: fixed } = applyArchitectureEdits(
      ir,
      [{ op: "set_property", resourceId: "app_db", key: "storage_encrypted", value: true }],
      ctx(2),
    );
    expect(of(fixed, "SEC-005")).toEqual([]);
  });
});
