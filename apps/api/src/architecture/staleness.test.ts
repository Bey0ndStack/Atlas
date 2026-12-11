import { describe, expect, it } from "vitest";
import { storedFindingsStale } from "./staleness";

const f = (id: string, over: { ruleVersion?: number; blocking?: boolean } = {}) => ({
  id,
  blocking: false,
  ...over,
});

describe("stored findings staleness (VAL-08)", () => {
  it("is not stale when the same findings come back, in any order", () => {
    expect(storedFindingsStale([f("a"), f("b")], [f("b"), f("a")])).toBe(false);
    expect(storedFindingsStale([], [])).toBe(false);
  });

  it("is stale when a finding appears, for example from a new rule or new requirement facts", () => {
    expect(storedFindingsStale([f("a")], [f("a"), f("b")])).toBe(true);
  });

  it("is stale when a finding disappears, for example a rule an organization disabled", () => {
    expect(storedFindingsStale([f("a"), f("b")], [f("a")])).toBe(true);
  });

  it("is stale when a rule was upgraded, and a missing version counts as version 1", () => {
    expect(storedFindingsStale([f("a", { ruleVersion: 1 })], [f("a", { ruleVersion: 2 })])).toBe(true);
    expect(storedFindingsStale([f("a")], [f("a", { ruleVersion: 1 })])).toBe(false);
  });

  it("is stale when a finding changed from advisory to blocking", () => {
    expect(storedFindingsStale([f("a")], [f("a", { blocking: true })])).toBe(true);
  });
});
