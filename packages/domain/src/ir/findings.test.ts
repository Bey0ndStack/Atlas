import { describe, expect, it } from "vitest";
import { compareStoredFindings } from "./findings";

/** VAL-08: when do the findings stored with a version stop matching today's validation? */
const f = (id: string, blocking = true, ruleVersion?: number) => ({ id, blocking, ruleVersion });

describe("compareStoredFindings", () => {
  it("is not stale when the same findings come back in a different order", () => {
    const r = compareStoredFindings(
      [f("SEC-001:db"), f("NET-002:vpc", false)],
      [f("NET-002:vpc", false), f("SEC-001:db")],
    );
    expect(r).toEqual({ stale: false, added: [], removed: [] });
  });

  it("treats a missing rule version as version 1, as stored findings from before M5 have none", () => {
    expect(compareStoredFindings([f("SEC-001:db")], [f("SEC-001:db", true, 1)]).stale).toBe(false);
  });

  it("is stale when today's validation adds a finding (a rule was enabled or requirements changed)", () => {
    const r = compareStoredFindings([f("SEC-001:db")], [f("SEC-001:db"), f("SEC-003:sg")]);
    expect(r).toEqual({ stale: true, added: ["SEC-003:sg@1:true"], removed: [] });
  });

  it("is stale when a stored finding no longer appears (a rule was disabled or the cause is gone)", () => {
    const r = compareStoredFindings([f("SEC-001:db"), f("SEC-003:sg")], [f("SEC-001:db")]);
    expect(r).toEqual({ stale: true, added: [], removed: ["SEC-003:sg@1:true"] });
  });

  it("is stale when the rule version changed, even if the finding id is the same", () => {
    const r = compareStoredFindings([f("SEC-003:sg", true, 1)], [f("SEC-003:sg", true, 2)]);
    expect(r.stale).toBe(true);
    expect(r.removed).toEqual(["SEC-003:sg@1:true"]);
    expect(r.added).toEqual(["SEC-003:sg@2:true"]);
  });

  it("is stale when only the blocking state changed (for example an override went stale)", () => {
    expect(compareStoredFindings([f("SEC-003:sg", false)], [f("SEC-003:sg", true)]).stale).toBe(true);
  });

  it("handles empty lists both ways", () => {
    expect(compareStoredFindings([], []).stale).toBe(false);
    expect(compareStoredFindings([], [f("ARCH-006:task")]).stale).toBe(true);
    expect(compareStoredFindings([f("ARCH-006:task")], []).stale).toBe(true);
  });
});
