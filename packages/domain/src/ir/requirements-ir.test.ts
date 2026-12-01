import { describe, expect, it } from "vitest";
import { exampleRequirements } from "./examples";
import { findMissingRequirements, requirementsIrSchema } from "./requirements-ir";

describe("Requirements IR", () => {
  it("parses the PRD example", () => {
    expect(requirementsIrSchema.safeParse(exampleRequirements()).success).toBe(true);
  });

  it("detects missing critical information explicitly", () => {
    const missing = findMissingRequirements(exampleRequirements());
    expect(missing.map((m) => m.path)).toEqual(["cloud.regions", "data.classification"]);
    expect(missing[0]?.question).toMatch(/region/i);
  });

  it("treats a rejected value as missing", () => {
    const ir = exampleRequirements();
    ir.preferences.compute = {
      value: "containers",
      provenance: {
        state: "rejected",
        source: { kind: "ai" },
        evidence: [],
        decidedBy: "u",
        decidedAt: "2026-11-30T08:00:00Z",
        revision: 2,
      },
    };
    expect(findMissingRequirements(ir).map((m) => m.path)).toContain("preferences.compute");
  });

  it("rejects invalid region codes", () => {
    const ir = exampleRequirements();
    ir.cloud.regions = {
      value: ["Ireland"],
      provenance: { state: "specified", source: { kind: "user" }, evidence: [], revision: 1 },
    };
    expect(requirementsIrSchema.safeParse(ir).success).toBe(false);
  });
});
