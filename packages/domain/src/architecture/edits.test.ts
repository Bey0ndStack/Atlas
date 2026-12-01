import { describe, expect, it } from "vitest";
import { validateArchitecture } from "../ir/validate";
import { applyUserDecision, emptyRequirements } from "../requirements/engine";
import { ArchitectureEditError, applyArchitectureEdits, diffArchitectures } from "./edits";
import { buildPattern } from "./patterns";

function base() {
  let r = emptyRequirements("p");
  let rev = 1;
  for (const [path, value] of Object.entries({
    "workload.type": "web_application",
    "cloud.regions": ["eu-west-1"],
    "traffic.expectedUsers": 50000,
    "availability.target": "high",
    "data.classification": "internal",
    "security.publicExposure": "internet_facing",
    "budget.priority": "balanced",
    "preferences.compute": "containers",
  }))
    r = applyUserDecision(r, { action: "set", path, value } as never, "u", new Date(), rev++);
  return buildPattern("ecs_fargate", {
    requirements: r,
    requirementsRevision: 8,
    projectId: "p",
    version: 1,
  });
}
const ctx = (version = 2) => ({ userId: "u1", at: new Date("2026-11-30T10:00:00Z"), version });

describe("applyArchitectureEdits", () => {
  it("resolves the blocking items and becomes generatable only after explicit approval", () => {
    const v1 = base();
    expect(validateArchitecture(v1).generatable).toBe(false);
    const { ir: v2 } = applyArchitectureEdits(
      v1,
      [
        {
          op: "set_property",
          resourceId: "app_task",
          key: "container_image",
          value: "123456789012.dkr.ecr.eu-west-1.amazonaws.com/shop:1.0.0",
        },
        { op: "set_property", resourceId: "app_task", key: "container_port", value: 8080 },
      ],
      ctx(2),
    );
    expect(
      v2.resources.find((r) => r.id === "app_task")!.properties.container_image!.provenance,
    ).toMatchObject({ state: "specified", source: { kind: "user", ref: "u1" } });
    const before = validateArchitecture(v2, {
      requirements: { exposure: "internet_facing", availability: "high", classification: "internal" },
    });
    expect(before.findings.every((f) => f.ruleId === "ARCH-008")).toBe(true);
    const { ir: v3, approved } = applyArchitectureEdits(v2, [{ op: "approve_all_proposed" }], ctx(3));
    expect(approved.length).toBeGreaterThan(10);
    expect(
      validateArchitecture(v3, {
        requirements: { exposure: "internet_facing", availability: "high", classification: "internal" },
      }),
    ).toMatchObject({ generatable: true, findings: [] });
    expect(v3.resources.find((r) => r.id === "app_db")!.properties.multi_az!.provenance).toMatchObject({
      state: "approved",
      decidedBy: "u1",
    });
    expect(v1.resources.find((r) => r.id === "app_db")!.properties.multi_az!.provenance.state).toBe(
      "proposed",
    ); // base untouched
  });

  it("rejects connections the catalog does not allow (VIS-02)", () => {
    expect(() =>
      applyArchitectureEdits(
        base(),
        [{ op: "add_relationship", type: "routes_to", from: "app_db", to: "web_alb" }],
        ctx(),
      ),
    ).toThrow(/not a valid connection/);
    expect(() =>
      applyArchitectureEdits(
        base(),
        [{ op: "add_relationship", type: "connects_to", from: "app_service", to: "app_service" }],
        ctx(),
      ),
    ).toThrow(ArchitectureEditError);
  });

  it("adds resources with required properties explicitly unknown, and enforces placement", () => {
    const { ir } = applyArchitectureEdits(
      base(),
      [{ op: "add_resource", resource: { id: "reports", kind: "aws.s3_bucket", name: "Reports" } }],
      ctx(),
    );
    const s3 = ir.resources.find((r) => r.id === "reports")!;
    expect(
      Object.values(s3.properties).every((t) => t.provenance.state === "unknown" && t.value === undefined),
    ).toBe(true);
    expect(() =>
      applyArchitectureEdits(
        base(),
        [
          {
            op: "add_resource",
            resource: { id: "db2", kind: "aws.rds_postgres", name: "x", parentId: "app_cluster" },
          },
        ],
        ctx(),
      ),
    ).toThrow(/cannot be placed/);
    expect(() =>
      applyArchitectureEdits(
        base(),
        [{ op: "set_property", resourceId: "app_db", key: "iops", value: 3000 }],
        ctx(),
      ),
    ).toThrow(/not a property/);
    expect(() =>
      applyArchitectureEdits(base(), [{ op: "remove_resource", resourceId: "main_vpc" }], ctx()),
    ).toThrow(/inside it first/);
  });

  it("removing a resource removes its relationships; layout and annotations persist", () => {
    const { ir } = applyArchitectureEdits(
      base(),
      [
        { op: "remove_resource", resourceId: "app_db" },
        { op: "move", resourceId: "web_alb", x: 10, y: 20 },
        {
          op: "add_annotation",
          statement: "Payments go through a PCI-scoped provider.",
          affects: ["app_service"],
        },
      ],
      ctx(),
    );
    expect(ir.relationships.some((r) => r.from === "app_db" || r.to === "app_db")).toBe(false);
    expect(ir.resources.find((r) => r.id === "web_alb")!.layout).toEqual({ x: 10, y: 20 });
    expect(ir.assumptions.at(-1)!.statement).toMatch(/PCI/);
    expect(validateArchitecture(ir).valid).toBe(true);
  });
});

describe("diffArchitectures", () => {
  it("reports added, removed, changed resources and relationships deterministically", () => {
    const a = base();
    const { ir: b } = applyArchitectureEdits(
      a,
      [
        { op: "set_property", resourceId: "app_db", key: "instance_class", value: "db.r6g.xlarge" },
        { op: "remove_resource", resourceId: "app_images" },
        { op: "add_resource", resource: { id: "reports", kind: "aws.s3_bucket", name: "Reports" } },
        { op: "add_relationship", type: "connects_to", from: "app_service", to: "reports" },
        { op: "rename_resource", resourceId: "web_alb", name: "Public ALB" },
      ],
      ctx(),
    );
    const d = diffArchitectures(a, b);
    expect(d.added).toEqual([{ id: "reports", kind: "aws.s3_bucket", name: "Reports" }]);
    expect(d.removed.map((r) => r.id)).toEqual(["app_images"]);
    expect(d.changed.find((c) => c.id === "app_db")!.properties).toEqual([
      {
        key: "instance_class",
        from: "db.r6g.large",
        to: "db.r6g.xlarge",
        fromState: "proposed",
        toState: "specified",
      },
    ]);
    expect(d.changed.find((c) => c.id === "web_alb")!.renamed).toEqual({
      from: "Application load balancer",
      to: "Public ALB",
    });
    expect(d.relationshipsAdded).toEqual(["app-service-connects-to-reports"]);
    expect(d.relationshipsRemoved).toContain("app-task-uses-app-images");
    expect(diffArchitectures(a, b)).toEqual(d);
  });
});
