import { describe, expect, it } from "vitest";
import type { Relationship, Resource } from "../ir/architecture-ir";
import type { Provenance } from "../ir/provenance";
import type { ArchModel } from "./common";
import { computeModule } from "./compute";
import { NETWORK_MODULE_INPUTS } from "./module";

const prov = (state: Provenance["state"] = "specified"): Provenance =>
  state === "approved"
    ? {
        state,
        source: { kind: "user" },
        evidence: [],
        decidedBy: "u",
        decidedAt: "2026-01-01T00:00:00.000Z",
        revision: 1,
      }
    : { state, source: { kind: "user" }, evidence: [], revision: 1 };

type Props = Record<string, string | number | boolean | undefined>;
const resource = (
  id: string,
  kind: Resource["kind"],
  properties: Props = {},
  parentId?: string,
): Resource => ({
  id,
  kind,
  name: id,
  parentId,
  properties: Object.fromEntries(
    Object.entries(properties).map(([k, value]) => [
      k,
      value === undefined ? { provenance: prov("unknown") } : { value, provenance: prov() },
    ]),
  ),
  provenance: prov("approved"),
});
const rel = (id: string, type: Relationship["type"], from: string, to: string): Relationship => ({
  id,
  type,
  from,
  to,
  provenance: prov("approved"),
});

/** Own fixture: one of everything, wired the way the catalog allows. Not shared with other test files. */
function fixture(): ArchModel {
  return {
    resources: [
      resource("app_service", "aws.ecs_service", { launch_type: "FARGATE", desired_count: 2 }, "main_vpc"),
      resource("app_task", "aws.ecs_task_definition", {
        cpu: "512",
        memory: 1024,
        container_image: "public.ecr.aws/nginx/nginx:stable",
        container_port: 8080,
      }),
      resource("app_cluster", "aws.ecs_cluster", { container_insights: true }),
      resource("task_role", "aws.iam_role", {
        trusted_service: "ecs-tasks.amazonaws.com",
        managed_policy_arns:
          "arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess, arn:aws:iam::aws:policy/AmazonSQSReadOnlyAccess",
      }),
      resource("app_repo", "aws.ecr_repository", { image_tag_mutability: "IMMUTABLE", scan_on_push: true }),
      resource("main_vpc", "aws.vpc"),
      resource("private_a", "aws.subnet", {}, "main_vpc"),
      resource("private_b", "aws.subnet", {}, "main_vpc"),
      resource("app_sg", "aws.security_group", {}, "main_vpc"),
    ],
    relationships: [
      rel("service_task", "uses", "app_service", "app_task"),
      rel("service_cluster", "uses", "app_service", "app_cluster"),
      rel("service_subnet_b", "uses", "app_service", "private_b"),
      rel("service_subnet_a", "uses", "app_service", "private_a"),
      rel("service_sg", "secured_by", "app_service", "app_sg"),
      rel("task_role_link", "assumes_role", "app_task", "task_role"),
      rel("task_repo", "uses", "app_task", "app_repo"),
    ],
  };
}

const withResource = (model: ArchModel, id: string, change: (r: Resource) => Resource): ArchModel => ({
  ...model,
  resources: model.resources.map((r) => (r.id === id ? change(r) : r)),
});
const withProps = (model: ArchModel, id: string, props: Props) =>
  withResource(model, id, (r) => ({ ...r, properties: resource(id, r.kind, props).properties }));
const without = (model: ArchModel, relId: string): ArchModel => ({
  ...model,
  relationships: model.relationships.filter((r) => r.id !== relId),
});
const reasons = (model: ArchModel) => computeModule.render(model).refusals;
const reasonFor = (model: ArchModel, id: string) =>
  reasons(model)
    .filter((r) => r.resourceId === id)
    .map((r) => r.reason)
    .join(" | ");

describe("compute module: shape", () => {
  it("covers the five compute kinds and takes the shared network inputs", () => {
    expect([...computeModule.kinds].sort()).toEqual([
      "aws.ecr_repository",
      "aws.ecs_cluster",
      "aws.ecs_service",
      "aws.ecs_task_definition",
      "aws.iam_role",
    ]);
    expect(computeModule.inputs).toEqual(NETWORK_MODULE_INPUTS);
    expect([...computeModule.relationships].sort()).toEqual(["assumes_role", "secured_by", "uses"]);
  });
});

describe("compute module: rendering", () => {
  it("renders a complete design with no refusals", () => {
    const out = computeModule.render(fixture());
    expect(out.refusals).toEqual([]);
    const main = out.main;
    expect(main).toContain('resource "aws_ecr_repository" "app_repo" {');
    expect(main).toContain('image_tag_mutability = "IMMUTABLE"');
    expect(main).toContain("scan_on_push = true");
    expect(main).toContain('name                 = lower("${var.name_prefix}-app_repo")');
    expect(main).toContain('resource "aws_iam_role" "task_role" {');
    expect(main).toContain('Principal = { Service = "ecs-tasks.amazonaws.com" }');
    expect(main).toContain('resource "aws_iam_role_policy_attachment" "task_role_policy_1" {');
    expect(main).toContain('policy_arn = "arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess"');
    expect(main).toContain('policy_arn = "arn:aws:iam::aws:policy/AmazonSQSReadOnlyAccess"');
    expect(main).toContain("role       = aws_iam_role.task_role.name");
    expect(main).toContain('value = "enabled"');
    expect(main).toContain('cpu                      = "512"');
    expect(main).toContain('memory                   = "1024"');
    expect(main).toContain("task_role_arn            = aws_iam_role.task_role.arn");
    expect(main).toContain('network_mode             = "awsvpc"');
    expect(main).toContain('portMappings = [{ containerPort = 8080, protocol = "tcp" }]');
    expect(main).toContain("cluster         = aws_ecs_cluster.app_cluster.arn");
    expect(main).toContain("task_definition = aws_ecs_task_definition.app_task.arn");
    expect(main).toContain("desired_count   = 2");
    expect(main).toContain('subnets         = [var.subnet_ids["private_a"], var.subnet_ids["private_b"]]');
    expect(main).toContain('security_groups = [var.security_group_ids["app_sg"]]');
    expect(main.endsWith("}\n")).toBe(true);
    expect(main).not.toMatch(/ +\n/);
  });

  it("writes the output maps in a fixed order keyed by Atlas id", () => {
    const outputs = computeModule.render(fixture()).outputs;
    expect(outputs.map((o) => o.name)).toEqual([
      "ecr_repository_urls",
      "iam_role_arns",
      "ecs_cluster_arns",
      "ecs_task_definition_arns",
      "ecs_service_names",
    ]);
    expect(outputs[0]!.entries).toEqual([["app_repo", "aws_ecr_repository.app_repo.repository_url"]]);
    expect(outputs[1]!.entries).toEqual([["task_role", "aws_iam_role.task_role.arn"]]);
    expect(outputs[4]!.entries).toEqual([["app_service", "aws_ecs_service.app_service.name"]]);
  });

  it("is byte-stable: resource and relationship order do not matter", () => {
    const model = fixture();
    const first = computeModule.render(model);
    const shuffled = computeModule.render({
      resources: [...model.resources].reverse(),
      relationships: [...model.relationships].reverse(),
    });
    expect(shuffled).toEqual(first);
    expect(computeModule.render(model)).toEqual(first);
  });

  it("writes explicit disabled Container Insights and omits the task role when none is linked", () => {
    const model = withProps(without(fixture(), "task_role_link"), "app_cluster", {
      container_insights: false,
    });
    const { main, refusals } = computeModule.render(model);
    expect(refusals).toEqual([]);
    expect(main).toContain('value = "disabled"');
    expect(main).not.toContain("task_role_arn");
  });

  it("renders only what is present: an ECR-only model has no ECS blocks and empty maps", () => {
    const model: ArchModel = { resources: [fixture().resources[4]!], relationships: [] };
    const out = computeModule.render(model);
    expect(out.main).not.toContain("aws_ecs");
    expect(out.outputs.find((o) => o.name === "ecs_service_names")!.entries).toEqual([]);
  });

  it("keeps text from the architecture inside one escaped string", () => {
    const hostile = 'x" }\nresource "aws_iam_user" "evil" {}\n${file("/etc/passwd")}';
    const model = withProps(fixture(), "app_task", {
      cpu: "512",
      memory: 1024,
      container_image: hostile.replace(/\s/g, ""),
      container_port: 80,
    });
    const { main } = computeModule.render(model);
    expect(main.split("\n").some((l) => l.startsWith('resource "aws_iam_user"'))).toBe(false);
    expect(main).toContain("$${file(");
    expect(main).not.toMatch(/(?<!\$)\$\{file/);
  });
});

describe("compute module: refusals (never defaults, never drops)", () => {
  it("refuses an unknown required property and names it", () => {
    const model = withProps(fixture(), "app_repo", { image_tag_mutability: undefined, scan_on_push: true });
    expect(reasonFor(model, "app_repo")).toContain("image_tag_mutability has no decided value");
  });

  it("refuses an invalid CPU and memory pairing, listing what is allowed", () => {
    const model = withProps(fixture(), "app_task", {
      cpu: "256",
      memory: 4096,
      container_image: "img:1",
      container_port: 80,
    });
    expect(reasonFor(model, "app_task")).toMatch(/4096 MiB .* 256 CPU units.*512, 1024, 2048/);
  });

  it("refuses a container image with whitespace and an out-of-range port", () => {
    const model = withProps(fixture(), "app_task", {
      cpu: "512",
      memory: 1024,
      container_image: "nginx latest",
      container_port: 70000,
    });
    const text = reasonFor(model, "app_task");
    expect(text).toContain("single image reference");
    expect(text).toContain("container_port must be a whole number from 1 to 65535");
  });

  it("refuses inline policy actions instead of granting them on *", () => {
    const model = withProps(fixture(), "task_role", {
      trusted_service: "ecs-tasks.amazonaws.com",
      policy_actions: "s3:GetObject",
    });
    expect(reasonFor(model, "task_role")).toContain('will not grant actions on "*"');
    expect(computeModule.render(model).main).not.toContain('"aws_iam_role" "task_role"');
  });

  it("refuses a malformed managed policy ARN and an unsupported service principal", () => {
    const model = withProps(fixture(), "task_role", {
      trusted_service: "lambda.amazonaws.com",
      managed_policy_arns: "AdministratorAccess",
    });
    const text = reasonFor(model, "task_role");
    expect(text).toContain('"lambda.amazonaws.com" is not a supported service principal');
    expect(text).toContain("not an IAM policy ARN");
  });

  it("refuses a task whose role does not trust ECS tasks, and a task with two roles", () => {
    const ec2 = withProps(fixture(), "task_role", { trusted_service: "ec2.amazonaws.com" });
    expect(reasonFor(ec2, "app_task")).toContain("does not trust ecs-tasks.amazonaws.com");
    const two: ArchModel = {
      resources: [
        ...fixture().resources,
        resource("other_role", "aws.iam_role", { trusted_service: "ecs-tasks.amazonaws.com" }),
      ],
      relationships: [
        ...fixture().relationships,
        rel("task_role_two", "assumes_role", "app_task", "other_role"),
      ],
    };
    expect(reasonFor(two, "app_task")).toContain("takes one");
  });

  it.each([
    ["service_task", "task definition"],
    ["service_cluster", "cluster"],
    ["service_subnet_a", "subnet"],
    ["service_subnet_b", "subnet"],
    ["service_sg", "security group"],
  ])("refuses a service missing its %s link", (relId, what) => {
    let model = without(fixture(), relId);
    // Removing one of two subnets is fine; remove both to test the empty case.
    if (relId.startsWith("service_subnet")) {
      model = without(without(fixture(), "service_subnet_a"), "service_subnet_b");
    }
    const text = reasonFor(model, "app_service");
    expect(text).toContain(`No ${what}`);
    expect(computeModule.render(model).main).not.toContain('"aws_ecs_service"');
  });

  it("refuses a service linked to two task definitions or two clusters, rather than picking one", () => {
    const model: ArchModel = {
      resources: [
        ...fixture().resources,
        resource("other_task", "aws.ecs_task_definition", {
          cpu: "256",
          memory: 512,
          container_image: "img:1",
          container_port: 80,
        }),
      ],
      relationships: [
        ...fixture().relationships,
        rel("service_task_two", "uses", "app_service", "other_task"),
      ],
    };
    expect(reasonFor(model, "app_service")).toContain("2 task definition (uses)s are linked");
  });

  it("refuses a service whose subnet or security group is in another VPC", () => {
    const model = withResource(fixture(), "private_b", (r) => ({ ...r, parentId: "other_vpc" }));
    expect(reasonFor(model, "app_service")).toContain("private_b is in a different VPC");
  });

  it("refuses a launch type other than FARGATE and a non-integer desired count", () => {
    const model = withProps(fixture(), "app_service", { launch_type: "EC2", desired_count: 1.5 });
    const text = reasonFor(model, "app_service");
    expect(text).toContain('launch_type "EC2" is not supported');
    expect(text).toContain("desired_count must be a whole number");
  });

  it("accepts desired_count 0 (a service that exists but runs nothing is a decision, not a default)", () => {
    const model = withProps(fixture(), "app_service", { launch_type: "FARGATE", desired_count: 0 });
    expect(reasons(model)).toEqual([]);
    expect(computeModule.render(model).main).toContain("desired_count   = 0");
  });

  it("refuses a relationship that points at a resource this module has no template for", () => {
    const model: ArchModel = {
      resources: [...fixture().resources, resource("web_alb", "aws.alb")],
      relationships: [...fixture().relationships, rel("bad_use", "uses", "app_service", "web_alb")],
    };
    expect(reasonFor(model, "app_service")).toContain("Relationship bad_use (uses) points to web_alb");
  });

  it("treats a rejected optional property as absent, not as a value", () => {
    const model = withResource(fixture(), "task_role", (r) => ({
      ...r,
      properties: {
        ...r.properties,
        policy_actions: {
          value: "s3:*",
          provenance: { ...prov("approved"), state: "rejected" as const },
        },
      },
    }));
    expect(reasons(model)).toEqual([]);
    expect(computeModule.render(model).main).not.toContain("s3:*");
  });
});
