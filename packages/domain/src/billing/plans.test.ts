import { describe, expect, it } from "vitest";
import { isWithinLimit, limitFor, PLANS } from "./plans";

describe("plan entitlements", () => {
  it("every plan defines a private document limit that grows with the plan (enterprise unlimited)", () => {
    const order = ["community", "pro", "team"] as const;
    const limits = order.map((k) => limitFor(k, "privateDocuments"));
    for (const l of limits) expect(l).toBeGreaterThan(0);
    expect(limits).toEqual([...limits].sort((a, b) => a! - b!));
    expect(limitFor("enterprise", "privateDocuments")).toBeNull();
    for (const plan of Object.values(PLANS)) expect(plan.limits).toHaveProperty("privateDocuments");
  });

  it("every plan defines a monthly hosted-embedding allowance that grows with the plan (enterprise unlimited)", () => {
    const limits = (["community", "pro", "team"] as const).map((k) =>
      limitFor(k, "embeddingCharactersPerMonth"),
    );
    for (const l of limits) expect(l).toBeGreaterThan(0);
    expect(limits).toEqual([...limits].sort((a, b) => a! - b!));
    expect(limitFor("enterprise", "embeddingCharactersPerMonth")).toBeNull();
  });

  it("isWithinLimit allows usage strictly below the limit, and anything when unlimited", () => {
    const l = limitFor("community", "privateDocuments")!;
    expect(isWithinLimit("community", "privateDocuments", l - 1)).toBe(true);
    expect(isWithinLimit("community", "privateDocuments", l)).toBe(false);
    expect(isWithinLimit("enterprise", "privateDocuments", 1_000_000)).toBe(true);
    // Unknown plan keys fall back to Community.
    expect(limitFor("no-such-plan", "privateDocuments")).toBe(l);
  });
});
