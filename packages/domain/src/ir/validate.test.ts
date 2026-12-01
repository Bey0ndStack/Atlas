import { describe, expect, it } from "vitest";
import type { ArchitectureIRInput } from "./architecture-ir";
import { exampleArchitecture } from "./examples";
import { validateArchitecture } from "./validate";

const ids = (ir: unknown) => validateArchitecture(ir).findings.map((f) => f.ruleId);
const mutate = (fn: (ir: ArchitectureIRInput) => void) => {
  const ir = exampleArchitecture();
  fn(ir);
  return ir;
};
const res = (ir: ArchitectureIRInput, id: string) => ir.resources.find((r) => r.id === id)!;

describe("validateArchitecture", () => {
  it("accepts the reference architecture with no findings", () => {
    const result = validateArchitecture(exampleArchitecture(), {
      requirements: { availability: "high", exposure: "internet_facing", classification: "internal" },
    });
    expect(result.findings).toEqual([]);
    expect(result.valid).toBe(true);
    expect(result.generatable).toBe(true);
  });

  it("is deterministic", () => {
    const ir = mutate((ir) => {
      res(ir, "app_db").properties!.publicly_accessible = {
        value: true,
        provenance: { state: "proposed", source: { kind: "ai" }, evidence: [], revision: 1 },
      };
      ir.relationships!.push({
        id: "loop_a",
        type: "depends_on",
        from: "app_task",
        to: "app_cluster",
        provenance: res(ir, "app_task").provenance,
      });
      ir.relationships!.push({
        id: "loop_b",
        type: "depends_on",
        from: "app_cluster",
        to: "app_task",
        provenance: res(ir, "app_task").provenance,
      });
    });
    expect(validateArchitecture(ir)).toEqual(validateArchitecture(structuredClone(ir)));
  });

  it("rejects documents that violate the schema (unsupported resource kind)", () => {
    const ir = mutate((ir) => {
      (ir.resources[0] as { kind: string }).kind = "aws.lambda_function"; // not in the catalog
    });
    const result = validateArchitecture(ir);
    expect(result.valid).toBe(false);
    expect(result.generatable).toBe(false);
    expect(result.findings[0]?.ruleId).toBe("ARCH-000");
  });

  it("rejects an unknown value that carries a value (no silent defaults)", () => {
    const ir = mutate((ir) => {
      res(ir, "app_db").properties!.multi_az = {
        value: false,
        provenance: { state: "unknown", source: { kind: "system" }, evidence: [], revision: 1 },
      };
    });
    expect(validateArchitecture(ir).valid).toBe(false);
  });

  it("detects duplicate ids", () => {
    const ir = mutate((ir) => ir.resources.push({ ...structuredClone(res(ir, "app_cluster")) }));
    expect(ids(ir)).toContain("ARCH-001");
  });

  it("detects dangling relationships", () => {
    const ir = mutate((ir) => {
      ir.relationships![0]!.to = "ghost_service";
    });
    expect(ids(ir)).toContain("ARCH-002");
  });

  it("represents connections as typed relationships and rejects meaningless ones", () => {
    const ir = mutate((ir) => {
      ir.relationships!.push({
        id: "db_routes_to_alb",
        type: "routes_to",
        from: "app_db",
        to: "web_alb",
        provenance: res(ir, "app_db").provenance,
      });
    });
    const f = validateArchitecture(ir).findings.find((f) => f.ruleId === "ARCH-003");
    expect(f?.blocking).toBe(true);
    expect(f?.resourceIds).toEqual(["app_db", "web_alb"]);
  });

  it("detects invalid placement", () => {
    const ir = mutate((ir) => {
      res(ir, "private_a").parentId = undefined;
      res(ir, "app_cluster").parentId = "main_vpc";
    });
    const placement = validateArchitecture(ir)
      .findings.filter((f) => f.ruleId === "ARCH-004")
      .map((f) => f.id);
    expect(placement).toEqual(["ARCH-004:app_cluster", "ARCH-004:private_a"]);
  });

  it("detects circular dependencies once per cycle", () => {
    const p = exampleArchitecture().resources[0]!.provenance;
    const ir = mutate((ir) => {
      ir.relationships!.push(
        { id: "c1", type: "depends_on", from: "app_task", to: "app_cluster", provenance: p },
        { id: "c2", type: "depends_on", from: "app_cluster", to: "web_alb", provenance: p },
        { id: "c3", type: "depends_on", from: "web_alb", to: "app_task", provenance: p },
      );
    });
    const cycles = validateArchitecture(ir).findings.filter((f) => f.ruleId === "ARCH-005");
    expect(cycles).toHaveLength(1);
    expect(cycles[0]!.evidence).toContain("app_cluster → web_alb → app_task → app_cluster");
  });

  it("flags unresolved required properties instead of inventing them", () => {
    const ir = mutate((ir) => {
      res(ir, "app_task").properties!.container_image = {
        provenance: { state: "unknown", source: { kind: "system" }, evidence: [], revision: 1 },
      };
      delete res(ir, "app_db").properties!.backup_retention_days;
    });
    const result = validateArchitecture(ir);
    expect(result.generatable).toBe(false);
    expect(result.findings.filter((f) => f.ruleId === "ARCH-006").map((f) => f.id)).toEqual([
      "ARCH-006:app_db.backup_retention_days",
      "ARCH-006:app_task.container_image",
    ]);
  });

  it("rejects properties outside the catalog", () => {
    const ir = mutate((ir) => {
      res(ir, "app_db").properties!.iops = { value: 3000, provenance: res(ir, "app_db").provenance };
    });
    expect(ids(ir)).toContain("ARCH-007");
  });

  it("rejects values of the wrong type", () => {
    const ir = mutate((ir) => {
      res(ir, "app_task").properties!.cpu = { value: "300", provenance: res(ir, "app_task").provenance };
    });
    expect(ids(ir)).toContain("ARCH-009");
  });

  it("requires approval for AI-proposed high-impact values", () => {
    const ir = mutate((ir) => {
      res(ir, "app_db").properties!.multi_az = {
        value: false,
        provenance: {
          state: "proposed",
          source: { kind: "ai" },
          rationale: "Lower cost",
          evidence: [],
          revision: 1,
        },
      };
    });
    const f = validateArchitecture(ir).findings.find((f) => f.ruleId === "ARCH-008");
    expect(f).toMatchObject({ requiresApproval: true, blocking: true, evidence: "Lower cost" });
  });

  it("detects a public database (SEC-001) and lets an explicit approval unblock it", () => {
    const ir = mutate((ir) => {
      res(ir, "app_db").properties!.publicly_accessible = {
        value: true,
        provenance: res(ir, "app_db").provenance,
      };
      ir.relationships!.find((r) => r.id === "db_subnet")!.to = "public_a";
    });
    const f = validateArchitecture(ir).findings.find((f) => f.ruleId === "SEC-001");
    expect(f?.severity).toBe("high");
    expect(f?.evidence).toContain("publicly_accessible = true");
    expect(f?.evidence).toContain("public_a");
    // The fixture's value is "approved" by a user, so the finding remains visible but does not block.
    expect(f?.blocking).toBe(false);

    const proposed = mutate((ir) => {
      res(ir, "app_db").properties!.publicly_accessible = {
        value: true,
        provenance: { state: "proposed", source: { kind: "ai" }, rationale: "x", evidence: [], revision: 1 },
      };
    });
    expect(validateArchitecture(proposed).findings.find((f) => f.ruleId === "SEC-001")?.blocking).toBe(true);
  });

  it("ignores rejected resources and relationships", () => {
    const ir = mutate((ir) => {
      const rejected = {
        state: "rejected" as const,
        source: { kind: "ai" as const },
        evidence: [],
        decidedBy: "u",
        decidedAt: "2026-11-30T08:00:00.000Z",
        revision: 1,
      };
      ir.resources.push({
        id: "eks",
        kind: "aws.ecs_cluster",
        name: "Rejected alt",
        parentId: "main_vpc",
        properties: {},
        provenance: rejected,
      });
      ir.relationships!.push({
        id: "bad",
        type: "routes_to",
        from: "app_db",
        to: "eks",
        provenance: rejected,
      });
    });
    expect(
      validateArchitecture(ir, {
        requirements: { availability: "high", exposure: "internet_facing", classification: "internal" },
      }).findings,
    ).toEqual([]);
  });
});
