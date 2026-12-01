import { describe, expect, it } from "vitest";
import { z } from "zod";
import { provenanceSchema, tracked } from "./provenance";

const base = { source: { kind: "user" as const }, evidence: [], revision: 1 };

describe("provenance", () => {
  it("requires decidedBy/decidedAt for approved and rejected", () => {
    expect(provenanceSchema.safeParse({ ...base, state: "approved" }).success).toBe(false);
    expect(
      provenanceSchema.safeParse({
        ...base,
        state: "approved",
        decidedBy: "u1",
        decidedAt: "2026-11-30T08:00:00Z",
      }).success,
    ).toBe(true);
  });

  it("requires a rationale for inferred values", () => {
    expect(provenanceSchema.safeParse({ ...base, source: { kind: "ai" }, state: "inferred" }).success).toBe(
      false,
    );
    expect(
      provenanceSchema.safeParse({ ...base, source: { kind: "ai" }, state: "inferred", rationale: "because" })
        .success,
    ).toBe(true);
  });

  it("does not let the AI 'specify' a value", () => {
    expect(provenanceSchema.safeParse({ ...base, source: { kind: "ai" }, state: "specified" }).success).toBe(
      false,
    );
  });

  it("keeps unknown distinct from false", () => {
    const t = tracked(z.boolean());
    expect(
      t.safeParse({ provenance: { ...base, source: { kind: "system" }, state: "unknown" } }).success,
    ).toBe(true);
    expect(
      t.safeParse({ value: false, provenance: { ...base, source: { kind: "system" }, state: "unknown" } })
        .success,
    ).toBe(false);
    expect(t.safeParse({ provenance: { ...base, state: "specified" } }).success).toBe(false);
  });
});
