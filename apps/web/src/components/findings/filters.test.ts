import { describe, expect, it } from "vitest";
import { exampleArchitecture, validateArchitecture, type Finding } from "@atlas/domain";
import { filterFindings, statusOf } from "./filters";
import { filterRules } from "../rules/filters";

/** Real findings from the deterministic validator: a public, unencrypted single-AZ database. */
function findings(): Finding[] {
  const ir = exampleArchitecture() as unknown as {
    resources: { kind: string; properties: Record<string, { value: unknown }> }[];
  };
  const db = ir.resources.find((r) => r.kind === "aws.rds_postgres")!;
  db.properties.publicly_accessible!.value = true;
  db.properties.multi_az!.value = false;
  db.properties.storage_encrypted!.value = false;
  return validateArchitecture(ir, { requirements: { availability: "high" } as never }).findings;
}

describe("findings filters", () => {
  const all = findings();

  it("works on real validator output with a mix of severities, categories and blocking states", () => {
    expect(all.length).toBeGreaterThanOrEqual(3);
    expect(new Set(all.map((f) => f.category)).size).toBeGreaterThan(1);
    expect(all.some((f) => f.blocking)).toBe(true);
    expect(all.some((f) => !f.blocking)).toBe(true);
  });

  it("an empty filter shows everything", () => {
    expect(filterFindings(all, {})).toHaveLength(all.length);
    expect(filterFindings(all, { severity: new Set(), query: "  " })).toHaveLength(all.length);
  });

  it("filters by severity set, category, rule, resource and blocking", () => {
    expect(filterFindings(all, { severity: new Set(["info"]) }).every((f) => f.severity === "info")).toBe(
      true,
    );
    expect(filterFindings(all, { severity: new Set(["high", "info"]) })).toHaveLength(
      all.filter((f) => f.severity === "high" || f.severity === "info").length,
    );
    expect(filterFindings(all, { category: "availability" }).map((f) => f.ruleId)).toEqual(["AV-002"]);
    expect(filterFindings(all, { rule: "SEC-005" })).toHaveLength(1);
    expect(filterFindings(all, { resource: "web_alb" }).every((f) => f.resourceIds.includes("web_alb"))).toBe(
      true,
    );
    expect(filterFindings(all, { blocking: "blocking" }).every((f) => f.blocking)).toBe(true);
    expect(filterFindings(all, { blocking: "non_blocking" }).every((f) => !f.blocking)).toBe(true);
  });

  it("combines filters with AND and searches message, evidence, rule and resource", () => {
    const r = filterFindings(all, { category: "security", blocking: "blocking" });
    expect(r.every((f) => f.category === "security" && f.blocking)).toBe(true);
    expect(filterFindings(all, { query: "app_db" }).length).toBeGreaterThan(0);
    expect(filterFindings(all, { query: "sec-005" }).map((f) => f.ruleId)).toEqual(["SEC-005"]);
    expect(filterFindings(all, { query: "no-such-text" })).toHaveLength(0);
  });

  it("derives approval status, including active and out-of-date overrides", () => {
    const blocking = all.find((f) => f.blocking)!;
    expect(statusOf(blocking)).toBe("open");
    expect(statusOf(all.find((f) => !f.blocking)!)).toBe("advisory");
    const o = { reason: "Accepted for the pilot", by: "u", at: "2026-01-01T00:00:00Z", evidenceHash: "x" };
    expect(statusOf({ ...blocking, blocking: false, override: { ...o, state: "active" } } as Finding)).toBe(
      "overridden",
    );
    expect(statusOf({ ...blocking, override: { ...o, state: "stale" } } as Finding)).toBe("stale_override");
    expect(
      filterFindings([{ ...blocking, override: { ...o, state: "stale" } } as Finding], {
        status: "stale_override",
      }),
    ).toHaveLength(1);
  });

  it("never mutates findings", () => {
    const snapshot = JSON.stringify(all);
    filterFindings(all, { severity: new Set(["high"]), blocking: "blocking", query: "db" });
    expect(JSON.stringify(all)).toBe(snapshot);
  });
});

describe("rule registry filters", () => {
  const rules = [
    {
      id: "SEC-001",
      name: "Database is not publicly accessible",
      description: "RDS",
      category: "security",
      severity: "high",
      blocking: true,
      overridable: true,
      enabled: true,
    },
    {
      id: "NET-004",
      name: "Load balancer placement",
      description: "ALB in public subnets",
      category: "network",
      severity: "medium",
      blocking: false,
      overridable: false,
      enabled: false,
    },
    {
      id: "ARCH-001",
      name: "Unique ids",
      description: "Structure",
      category: "structure",
      severity: "critical",
      blocking: true,
      overridable: false,
      enabled: true,
    },
  ];
  it("searches id, name and description case-insensitively", () => {
    expect(filterRules(rules, { q: "sec-0" }).map((r) => r.id)).toEqual(["SEC-001"]);
    expect(filterRules(rules, { q: "alb" }).map((r) => r.id)).toEqual(["NET-004"]);
  });
  it("filters by category, severity and mode", () => {
    expect(filterRules(rules, { category: "network" })).toHaveLength(1);
    expect(filterRules(rules, { severity: "critical" }).map((r) => r.id)).toEqual(["ARCH-001"]);
    expect(filterRules(rules, { mode: "blocking" }).map((r) => r.id)).toEqual(["SEC-001", "ARCH-001"]);
    expect(filterRules(rules, { mode: "advisory" }).map((r) => r.id)).toEqual(["NET-004"]);
    expect(filterRules(rules, { mode: "overridable" }).map((r) => r.id)).toEqual(["SEC-001"]);
    expect(filterRules(rules, { mode: "disabled" }).map((r) => r.id)).toEqual(["NET-004"]);
    expect(filterRules(rules, {})).toHaveLength(3);
  });
});
