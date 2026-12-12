import { describe, expect, it } from "vitest";
import { blockerLines, blockerTitle } from "./terraform-blockers";

describe("blockerLines", () => {
  it("renders each blocker kind on readable lines", () => {
    expect(
      blockerLines({
        code: "unsupported_kinds",
        message: "m",
        items: [{ resourceId: "db", kind: "aws.rds_postgres" }],
      }),
    ).toEqual(["db (aws.rds_postgres)"]);
    expect(
      blockerLines({
        code: "unresolved_properties",
        message: "m",
        items: [{ resourceId: "vpc", property: "cidr_block", state: "unknown" }],
      }),
    ).toEqual(["vpc.cidr_block is unknown"]);
    expect(
      blockerLines({
        code: "blocking_findings",
        message: "m",
        findings: [{ id: "f", ruleId: "SEC-001", resourceIds: [], message: "Open to the world" }],
      }),
    ).toEqual(["SEC-001: Open to the world"]);
  });

  it("has no lines for a blocker without items, and falls back for unknown codes", () => {
    expect(blockerLines({ code: "not_approved", message: "m" })).toEqual([]);
    expect(blockerLines({ code: "future_code", message: "m", items: [{ a: "x", b: "y" }] })).toEqual([
      "x – y",
    ]);
    expect(blockerTitle("future_code")).toBe("future code");
    expect(blockerTitle("not_approved")).toBe("Architecture is not approved");
  });
});
