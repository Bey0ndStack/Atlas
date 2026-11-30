import { describe, expect, it } from "vitest";
import { applyUserDecision, buildPattern, CATALOG, emptyRequirements } from "@atlas/domain";
import { createDraft, push, redo, undo, view } from "./draft";
import { containerAt, irToFlow } from "./layout";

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
function ir() {
  let r = emptyRequirements("p");
  let rev = 1;
  for (const [p, value] of Object.entries(REQ))
    r = applyUserDecision(r, { action: "set", path: p, value } as never, "u", new Date(), rev++);
  return buildPattern("ecs_fargate", {
    requirements: r,
    requirementsRevision: 8,
    projectId: "p",
    version: 1,
  });
}

describe("canvas mapping (VIS-01)", () => {
  it("renders every resource as a catalog node, groups VPC → AZ → subnet, and nests children", () => {
    const a = ir();
    const { nodes, edges } = irToFlow(a);
    const resourceIds = nodes
      .filter((n) => !n.id.startsWith("az:"))
      .map((n) => n.id)
      .sort();
    expect(resourceIds).toEqual(a.resources.map((r) => r.id).sort());
    for (const n of nodes.filter((n) => n.type === "resource"))
      expect(n.data.kind === "resource" && CATALOG[n.data.resource.kind]).toBeTruthy();
    expect(nodes.find((n) => n.id === "az:main_vpc:eu-west-1a")).toMatchObject({
      parentId: "main_vpc",
      draggable: false,
    });
    expect(nodes.find((n) => n.id === "private_a")).toMatchObject({ parentId: "az:main_vpc:eu-west-1a" });
    expect(nodes.find((n) => n.id === "nat_a")).toMatchObject({ parentId: "public_a" });
    expect(nodes.find((n) => n.id === "web_alb")).toMatchObject({ parentId: "main_vpc" });
    expect(nodes.find((n) => n.id === "app_images")!.parentId).toBeUndefined();
    // Parents always precede children (React Flow requirement).
    const order = nodes.map((n) => n.id);
    for (const n of nodes)
      if (n.parentId) expect(order.indexOf(n.parentId)).toBeLessThan(order.indexOf(n.id));
    // Every edge is a typed IR relationship; network wiring is hidden unless requested.
    expect(edges.every((e) => a.relationships.some((r) => r.id === e.id && r.type === e.data.type))).toBe(
      true,
    );
    expect(edges.some((e) => e.data.network)).toBe(false);
    expect(irToFlow(a, { showNetwork: true }).edges).toHaveLength(a.relationships.length);
    expect(irToFlow(a)).toEqual(irToFlow(a)); // deterministic
  });

  it("stored positions win and convert to parent-relative coordinates", () => {
    const a = ir();
    const vpc = irToFlow(a).boxes.get("main_vpc")!;
    a.resources.find((r) => r.id === "web_alb")!.layout = { x: vpc.x + 500, y: vpc.y + 300 };
    const n = irToFlow(a).nodes.find((x) => x.id === "web_alb")!;
    expect(n.position).toEqual({ x: 500, y: 300 });
    const { boxes } = irToFlow(a);
    const priv = boxes.get("private_a")!;
    expect(containerAt(a, boxes, { x: priv.x + 5, y: priv.y + 5 })!.id).toBe("private_a");
  });

  it("marks resources with blocking findings", () => {
    const a = ir();
    const d = view(createDraft(1, a));
    const task = irToFlow(a, { findings: d.findings }).nodes.find((n) => n.id === "app_task")!;
    expect(task.data.severity).toBe("blocking");
  });
});

describe("draft, undo and redo (VIS-03, VIS-04)", () => {
  it("applies inspector edits as user-specified, undoes and redoes them, and keeps the base untouched", () => {
    const a = ir();
    let d = createDraft(1, a);
    d = push(d, "Set image", [
      { op: "set_property", resourceId: "app_task", key: "container_image", value: "repo/app:1" },
    ]).draft;
    d = push(d, "Move", [{ op: "move", resourceId: "web_alb", x: 10, y: 10 }]).draft;
    d = push(d, "Move", [{ op: "move", resourceId: "web_alb", x: 20, y: 30 }]).draft;
    let v = view(d);
    expect(v.edits.filter((e) => e.op === "move")).toEqual([
      { op: "move", resourceId: "web_alb", x: 20, y: 30 },
    ]);
    const t = v.ir.resources.find((r) => r.id === "app_task")!.properties.container_image!;
    expect(t).toMatchObject({ value: "repo/app:1", provenance: { state: "specified" } });
    expect(v.findings.some((f) => f.ruleId === "ARCH-006" && f.message.includes("container_image"))).toBe(
      false,
    );
    d = undo(undo(undo(d)));
    v = view(d);
    expect(v.dirty).toBe(false);
    expect(
      v.ir.resources.find((r) => r.id === "app_task")!.properties.container_image!.provenance.state,
    ).toBe("unknown");
    d = redo(d);
    expect(view(d).ir.resources.find((r) => r.id === "app_task")!.properties.container_image!.value).toBe(
      "repo/app:1",
    );
    // A new action after undo drops the redo branch.
    d = push(d, "Rename", [{ op: "rename_resource", resourceId: "web_alb", name: "Edge" }]).draft;
    expect(view(d).canRedo).toBe(false);
    expect(a.resources.find((r) => r.id === "app_task")!.properties.container_image!.value).toBeUndefined();
  });

  it("rejects invalid connections and placements without changing the draft", () => {
    const d = createDraft(1, ir());
    const bad = push(d, "Connect", [
      { op: "add_relationship", type: "routes_to", from: "app_db", to: "web_alb" },
    ]);
    expect(bad.error).toMatch(/not a valid connection/);
    expect(bad.draft).toBe(d);
    const badPlace = push(d, "Add", [
      {
        op: "add_resource",
        resource: { id: "db2", kind: "aws.rds_postgres", name: "DB", parentId: "public_a" },
      },
    ]);
    expect(badPlace.error).toMatch(/cannot be placed/);
  });

  it("new resources start with required properties unknown, never filled", () => {
    const d = push(createDraft(1, ir()), "Add", [
      {
        op: "add_resource",
        resource: { id: "reports", kind: "aws.s3_bucket", name: "Reports", layout: { x: 0, y: 0 } },
      },
    ]).draft;
    const s3 = view(d).ir.resources.find((r) => r.id === "reports")!;
    expect(
      Object.values(s3.properties).every((t) => t.value === undefined && t.provenance.state === "unknown"),
    ).toBe(true);
    expect(
      view(d).findings.filter((f) => f.resourceIds.includes("reports") && f.ruleId === "ARCH-006"),
    ).toHaveLength(3);
  });
});
