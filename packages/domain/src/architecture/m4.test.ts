import { readFileSync } from "node:fs";
import path from "node:path";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { importDrawio, DrawioImportError } from "../import/drawio";
import { allowedRelationshipTypes } from "../ir/catalog";
import { validateArchitecture } from "../ir/validate";
import { applyUserDecision, emptyRequirements } from "../requirements/engine";
import { CombineError, combineArchitectures } from "./combine";
import { costProfile } from "./cost";
import { applyArchitectureEdits } from "./edits";
import { buildPattern } from "./patterns";

const REQ: Record<string, unknown> = {
  "workload.type": "web_application",
  "cloud.regions": ["eu-west-1"],
  "traffic.expectedUsers": 50000,
  "availability.target": "high",
  "data.classification": "internal",
  "security.publicExposure": "internet_facing",
  "budget.priority": "balanced",
  "preferences.compute": "containers",
};
function reqs(v = REQ) {
  let r = emptyRequirements("p");
  let rev = 1;
  for (const [p, value] of Object.entries(v))
    r = applyUserDecision(r, { action: "set", path: p, value } as never, "u", new Date(), rev++);
  return r;
}
const build = (pattern: "ecs_fargate" | "ec2_autoscaling", version: number) =>
  buildPattern(pattern, { requirements: reqs(), requirementsRevision: 8, projectId: "p", version });
const at = new Date("2026-11-30T12:00:00Z");
const FIXTURE = readFileSync(path.join(__dirname, "../import/fixtures/shop.drawio"), "utf8");

describe("cost profile (ALT-02)", () => {
  it("lists IR-derived cost drivers and is explicitly not a price", () => {
    const c = costProfile(build("ecs_fargate", 1));
    expect(c.basis).toBe("rough_assumptions");
    expect(c.disclaimer).toMatch(/not a price/);
    expect(c.drivers.join("\n")).toMatch(/2 Fargate task\(s\) × 1 vCPU \/ 2 GB/);
    expect(c.drivers.join("\n")).toMatch(/2× NAT gateway/);
    expect(c.drivers.join("\n")).toMatch(/db\.r6g\.large, Multi-AZ/);
    expect(c.drivers.join(" ")).not.toMatch(/\$|USD/);
    expect(costProfile(build("ec2_autoscaling", 2)).drivers.join("\n")).toMatch(
      /2× m6i\.large EC2 instances \(scales up to 6\)/,
    );
  });
});

describe("combining alternatives (ALT-04)", () => {
  it("takes the compute layer from another alternative and keeps the rest", () => {
    const base = build("ecs_fargate", 1);
    const donor = build("ec2_autoscaling", 2);
    const ir = combineArchitectures({
      base,
      baseLabel: "v1",
      donor,
      donorLabel: "v2",
      take: ["compute"],
      version: 3,
      userId: "u",
      at,
    });
    const ids = ir.resources.map((r) => r.id);
    expect(ids).toContain("app_asg");
    expect(ids).not.toContain("app_service");
    expect(ids).toContain("app_db");
    expect(
      ir.relationships.some((r) => r.from === "web_alb" && r.to === "app_asg" && r.type === "routes_to"),
    ).toBe(true);
    expect(ir.relationships.some((r) => r.to === "app_service" || r.from === "app_service")).toBe(false);
    expect(validateArchitecture(ir).valid).toBe(true);
    expect(ir.assumptions.at(-1)!.statement).toMatch(/Combined: compute from v2/);
  });

  it("rejects incompatible combinations with reasons instead of merging", () => {
    const base = build("ecs_fargate", 1);
    const donor = build("ec2_autoscaling", 2);
    // A base whose network lost private_b cannot host the donor's compute that uses it.
    const { ir: noPrivB } = applyArchitectureEdits(
      base,
      [
        ...base.relationships
          .filter((r) => r.to === "private_b" || r.from === "private_b")
          .map((r) => ({ op: "remove_relationship" as const, relationshipId: r.id })),
        { op: "remove_resource", resourceId: "private_b" },
      ],
      { userId: "u", at, version: 5 },
    );
    expect(() =>
      combineArchitectures({
        base: noPrivB,
        baseLabel: "v5",
        donor,
        donorLabel: "v2",
        take: ["compute"],
        version: 6,
        userId: "u",
        at,
      }),
    ).toThrow(/needs private_b/);
    expect(() =>
      combineArchitectures({
        base,
        baseLabel: "v1",
        donor: { ...donor, requirementsRevision: 9 },
        donorLabel: "v2",
        take: ["data"],
        version: 6,
        userId: "u",
        at,
      }),
    ).toThrow(CombineError);
    expect(() =>
      combineArchitectures({
        base,
        baseLabel: "v1",
        donor,
        donorLabel: "v2",
        take: ["network", "compute", "data"],
        version: 6,
        userId: "u",
        at,
      }),
    ).toThrow(/select that alternative/);
  });
});

describe("relationship typing (VIS-02)", () => {
  it("lists only catalog-allowed types, generic dependency last", () => {
    expect(allowedRelationshipTypes("aws.alb", "aws.ecs_service")[0]).toBe("routes_to");
    expect(allowedRelationshipTypes("aws.rds_postgres", "aws.alb")).not.toContain("routes_to");
  });
});

describe("draw.io import (VIS-05)", () => {
  const run = (xml = FIXTURE) =>
    importDrawio({
      xml,
      fileName: "shop.drawio",
      projectId: "p",
      version: 1,
      requirementsRevision: 0,
      userId: "u",
    });

  it("maps supported AWS shapes, placement, AZ and CIDR labels; never invents properties", () => {
    const { ir, summary } = run();
    expect(summary.recognized.map((r) => r.kind).sort()).toEqual([
      "aws.alb",
      "aws.ecs_service",
      "aws.rds_postgres",
      "aws.s3_bucket",
      "aws.subnet",
      "aws.subnet",
      "aws.vpc",
    ]);
    const priv = ir.resources.find((r) => r.id === "private_subnet")!;
    expect(priv).toMatchObject({ parentId: "shop_vpc" });
    expect(priv.properties.availability_zone).toMatchObject({
      value: "eu-west-1a",
      provenance: { state: "inferred", source: { kind: "document" } },
    });
    expect(priv.properties.cidr_block!.value).toBe("10.0.10.0/24");
    expect(ir.provider.region.value).toBe("eu-west-1");
    const db = ir.resources.find((r) => r.id === "orders_db")!;
    expect(
      Object.values(db.properties).every((t) => t.value === undefined && t.provenance.state === "unknown"),
    ).toBe(true);
    expect(summary.unresolvedProperties).toContain("orders_db.multi_az");
  });

  it("imports only unambiguous, allowed connectors and flags the rest", () => {
    const { summary } = run();
    expect(summary.relationships.map((r) => r.type).sort()).toEqual([
      "connects_to",
      "connects_to",
      "routes_to",
    ]);
    expect(summary.warnings.join("\n")).toMatch(/labelled "routes to", which the catalog does not allow/);
    expect(summary.warnings.join("\n")).toMatch(/CDN → Web ALB touches a shape that was not imported/);
    expect(summary.warnings.join("\n")).toMatch(/not attached at both ends/);
  });

  it("preserves unknown shapes as review notes and blocks approval until reviewed (ARCH-010)", () => {
    const { ir, summary } = run();
    expect(summary.unmapped.map((u) => u.label)).toEqual(["CDN", "PCI scope: payments handled by provider"]);
    const v = validateArchitecture(ir);
    expect(v.generatable).toBe(false);
    expect(v.findings.filter((f) => f.ruleId === "ARCH-010").length).toBeGreaterThan(5);
    const notes = ir.assumptions.map((a) => a.id);
    const { ir: reviewed } = applyArchitectureEdits(
      ir,
      [
        { op: "approve_all_proposed" },
        ...notes.map((id) => ({
          op: "resolve_annotation" as const,
          annotationId: id,
          resolution: "acknowledge" as const,
        })),
      ],
      { userId: "u", at, version: 2 },
    );
    expect(validateArchitecture(reviewed).findings.filter((f) => f.ruleId === "ARCH-010")).toEqual([]);
    expect(reviewed.assumptions.every((a) => a.provenance.state === "approved")).toBe(true);
  });

  it("decodes compressed diagrams and rejects files without AWS shapes", () => {
    const inner = FIXTURE.slice(FIXTURE.indexOf("<mxGraphModel"), FIXTURE.indexOf("</diagram>"));
    const payload = deflateRawSync(Buffer.from(encodeURIComponent(inner))).toString("base64");
    const compressed = `<mxfile><diagram id="x" name="Packed">${payload}</diagram></mxfile>`;
    const out = importDrawio({
      xml: compressed,
      fileName: "p.drawio",
      projectId: "p",
      version: 1,
      requirementsRevision: 0,
      userId: "u",
      inflateRaw: (b) => inflateRawSync(b).toString("utf8"),
    });
    expect(out.summary.recognized).toHaveLength(7);
    expect(() =>
      run(
        '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" value="hello" vertex="1" parent="0"><mxGeometry width="10" height="10" as="geometry"/></mxCell></root></mxGraphModel>',
      ),
    ).toThrow(/No supported AWS resources/);
    expect(() => run("<not-xml")).toThrow(DrawioImportError);
  });
});
