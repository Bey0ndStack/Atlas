import type { Relationship, Resource } from "../ir/architecture-ir";
import { byText, nameTag, networkRef, ofKind, ref, type ArchModel } from "./common";
import { alignedAttributes, block, file, hclList, hclString, type Attribute } from "./hcl";
import { NETWORK_MODULE_INPUTS, type RenderedModule, type TemplateModule } from "./module";

/** Kinds this module has templates for. Anything it cannot express faithfully is refused, never defaulted (TF-04). */
export const COMPUTE_KINDS = [
  "aws.ecr_repository",
  "aws.iam_role",
  "aws.ecs_cluster",
  "aws.ecs_task_definition",
  "aws.ecs_service",
] as const;

/**
 * Relationship types accepted when the `from` resource is one of {@link COMPUTE_KINDS}. `connects_to` (service to
 * database or bucket) is deliberately absent: it would need security group rules or IAM grants that the architecture
 * does not describe, so the gate reports it as unsupported instead of this module dropping it.
 */
export const COMPUTE_RELATIONSHIPS = ["uses", "secured_by", "assumes_role"] as const;

/** Decision states whose value may be written to Terraform (the same set the generator gate uses). */
const USABLE_STATES = new Set(["specified", "approved", "inferred"]);

/** Fargate task sizes: CPU units → allowed memory in MiB (AWS "Task CPU and memory" table, up to 4 vCPU). */
const FARGATE_MEMORY: Record<string, readonly number[]> = {
  "256": [512, 1024, 2048],
  "512": [1024, 2048, 3072, 4096],
  "1024": [2048, 3072, 4096, 5120, 6144, 7168, 8192],
  "2048": range(4096, 16384, 1024),
  "4096": range(8192, 30720, 1024),
};

function range(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let n = from; n <= to; n += step) out.push(n);
  return out;
}

const TRUSTED_SERVICES = ["ecs-tasks.amazonaws.com", "ec2.amazonaws.com", "eks.amazonaws.com"] as const;
const IAM_POLICY_ARN = /^arn:aws(-[a-z]+)*:iam::(aws|[0-9]{12}):policy\/[A-Za-z0-9+=,.@_/-]+$/;

/** `"${var.name_prefix}-<id>"`, the physical name every named resource gets. Ids are snake_case, so no escaping. */
const prefixed = (id: string) => `"\${var.name_prefix}-${id}"`;

type Refuse = (resourceId: string, reason: string) => void;

/** Reads one property. Returns undefined (after recording a refusal when it matters) if there is no usable value. */
function readProperty(
  resource: Resource,
  key: string,
  required: boolean,
  refuse: Refuse,
): string | number | boolean | undefined {
  const tracked = resource.properties[key];
  if (!tracked) {
    if (required) refuse(resource.id, `${key} is not set; Atlas does not choose a value for it.`);
    return undefined;
  }
  // A rejected optional value means "not wanted": it is absent, not a default.
  if (tracked.provenance.state === "rejected" && !required) return undefined;
  if (tracked.value === undefined || !USABLE_STATES.has(tracked.provenance.state)) {
    refuse(
      resource.id,
      `${key} has no decided value (state: ${tracked.provenance.state}); Atlas does not guess it.`,
    );
    return undefined;
  }
  return tracked.value;
}

function readString(resource: Resource, key: string, required: boolean, refuse: Refuse): string | undefined {
  const value = readProperty(resource, key, required, refuse);
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    refuse(resource.id, `${key} must be text.`);
    return undefined;
  }
  return value;
}

function readBoolean(resource: Resource, key: string, refuse: Refuse): boolean | undefined {
  const value = readProperty(resource, key, true, refuse);
  if (value === undefined) return undefined;
  if (typeof value !== "boolean") {
    refuse(resource.id, `${key} must be true or false.`);
    return undefined;
  }
  return value;
}

function readInteger(
  resource: Resource,
  key: string,
  min: number,
  max: number,
  refuse: Refuse,
): number | undefined {
  const value = readProperty(resource, key, true, refuse);
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    refuse(resource.id, `${key} must be a whole number from ${min} to ${max}.`);
    return undefined;
  }
  return value;
}

function renderCompute(model: ArchModel): { main: string; refusals: RenderedModule["refusals"] } {
  const refusals: RenderedModule["refusals"] = [];
  const refuse: Refuse = (resourceId, reason) => refusals.push({ resourceId, reason });
  const byId = new Map(model.resources.map((r) => [r.id, r]));
  const relationships = [...model.relationships].sort((a, b) => byText(a.id, b.id));
  const blocks: string[][] = [];

  /** Outgoing relationships of one resource, split by type and checked against the target kinds this module expects. */
  const targets = (from: Resource, type: Relationship["type"], kinds: readonly string[]): Resource[] => {
    const found: Resource[] = [];
    for (const rel of relationships.filter((r) => r.from === from.id && r.type === type)) {
      const target = byId.get(rel.to);
      if (!target || !kinds.includes(target.kind))
        refuse(from.id, `Relationship ${rel.id} (${type}) points to ${rel.to}, which has no template here.`);
      else found.push(target);
    }
    return found.sort((a, b) => byText(a.id, b.id));
  };

  // ECR repositories.
  for (const repo of ofKind(model, "aws.ecr_repository")) {
    const mutability = readString(repo, "image_tag_mutability", true, refuse);
    const scan = readBoolean(repo, "scan_on_push", refuse);
    if (mutability !== undefined && mutability !== "MUTABLE" && mutability !== "IMMUTABLE")
      refuse(repo.id, `image_tag_mutability must be MUTABLE or IMMUTABLE, not "${mutability}".`);
    else if (mutability !== undefined && scan !== undefined)
      blocks.push(
        block(`resource "aws_ecr_repository" "${repo.id}"`, [
          ...alignedAttributes([
            // ECR repository names must be lowercase; the prefix comes from variables, so lower() is applied.
            ["name", `lower(${prefixed(repo.id)})`],
            ["image_tag_mutability", hclString(mutability)],
            ["tags", nameTag(repo.id)],
          ]),
          "",
          ...block("image_scanning_configuration", alignedAttributes([["scan_on_push", String(scan)]])),
        ]),
      );
  }

  // IAM roles. Inline policies are refused: the architecture lists actions but never the resources they apply to.
  for (const role of ofKind(model, "aws.iam_role")) {
    const service = readString(role, "trusted_service", true, refuse);
    const actions = readString(role, "policy_actions", false, refuse);
    const managed = readString(role, "managed_policy_arns", false, refuse);
    let ok = true;
    if (service !== undefined && !(TRUSTED_SERVICES as readonly string[]).includes(service)) {
      refuse(role.id, `trusted_service "${service}" is not a supported service principal.`);
      ok = false;
    }
    if (actions !== undefined && actions.trim() !== "") {
      refuse(
        role.id,
        'policy_actions would need a Resource scope, which the architecture does not carry. Atlas will not grant actions on "*"; attach a managed policy or write the policy by hand.',
      );
      ok = false;
    }
    const arns: string[] = [];
    if (managed !== undefined && managed.trim() !== "") {
      for (const raw of managed.split(",")) {
        const arn = raw.trim();
        if (!IAM_POLICY_ARN.test(arn)) {
          refuse(role.id, `managed_policy_arns contains "${raw.trim()}", which is not an IAM policy ARN.`);
          ok = false;
        } else arns.push(arn);
      }
    }
    if (service === undefined || !ok) continue;

    blocks.push(
      block(`resource "aws_iam_role" "${role.id}"`, [
        ...alignedAttributes([
          ["name", prefixed(role.id)],
          ["tags", nameTag(role.id)],
        ]),
        "",
        "assume_role_policy = jsonencode({",
        '  Version   = "2012-10-17"',
        "  Statement = [",
        "    {",
        ...alignedAttributes([
          ["Effect", '"Allow"'],
          ["Principal", `{ Service = ${hclString(service)} }`],
          ["Action", '"sts:AssumeRole"'],
        ]).map((l) => `      ${l}`),
        "    }",
        "  ]",
        "})",
      ]),
    );
    [...new Set(arns)].sort(byText).forEach((arn, i) =>
      blocks.push(
        block(
          `resource "aws_iam_role_policy_attachment" "${role.id}_policy_${i + 1}"`,
          alignedAttributes([
            ["role", ref("aws_iam_role", role.id, "name")],
            ["policy_arn", hclString(arn)],
          ]),
        ),
      ),
    );
  }

  // ECS clusters.
  for (const cluster of ofKind(model, "aws.ecs_cluster")) {
    const insights = readBoolean(cluster, "container_insights", refuse);
    if (insights === undefined) continue;
    blocks.push(
      block(`resource "aws_ecs_cluster" "${cluster.id}"`, [
        ...alignedAttributes([
          ["name", prefixed(cluster.id)],
          ["tags", nameTag(cluster.id)],
        ]),
        "",
        ...block(
          "setting",
          alignedAttributes([
            ["name", hclString("containerInsights")],
            ["value", hclString(insights ? "enabled" : "disabled")],
          ]),
        ),
      ]),
    );
  }

  // ECS task definitions (Fargate only: the catalog's launch type).
  for (const task of ofKind(model, "aws.ecs_task_definition")) {
    const cpu = readString(task, "cpu", true, refuse);
    const memory = readInteger(task, "memory", 1, 1_000_000, refuse);
    const image = readString(task, "container_image", true, refuse);
    const port = readInteger(task, "container_port", 1, 65535, refuse);
    const roles = targets(task, "assumes_role", ["aws.iam_role"]);
    targets(task, "uses", ["aws.ecr_repository"]);

    let ok = cpu !== undefined && memory !== undefined && image !== undefined && port !== undefined;
    if (cpu !== undefined && memory !== undefined) {
      const allowed = FARGATE_MEMORY[cpu];
      if (!allowed) {
        refuse(task.id, `cpu "${cpu}" is not a Fargate size Atlas supports.`);
        ok = false;
      } else if (!allowed.includes(memory)) {
        refuse(
          task.id,
          `${memory} MiB of memory is not valid with ${cpu} CPU units on Fargate (allowed: ${allowed.join(", ")}).`,
        );
        ok = false;
      }
    }
    if (image !== undefined && (image.trim() === "" || /\s/.test(image))) {
      refuse(task.id, "container_image must be a single image reference without spaces.");
      ok = false;
    }
    if (roles.length > 1) {
      refuse(
        task.id,
        `assumes_role names ${roles.length} roles (${roles.map((r) => r.id).join(", ")}); a task definition takes one.`,
      );
      ok = false;
    }
    const role = roles[0];
    if (role && readString(role, "trusted_service", true, () => {}) !== "ecs-tasks.amazonaws.com") {
      refuse(task.id, `${role.id} does not trust ecs-tasks.amazonaws.com, so an ECS task cannot assume it.`);
      ok = false;
    }
    if (!ok) continue;

    blocks.push(
      block(`resource "aws_ecs_task_definition" "${task.id}"`, [
        ...alignedAttributes([
          ["family", prefixed(task.id)],
          ["requires_compatibilities", hclList([hclString("FARGATE")])],
          ["network_mode", hclString("awsvpc")],
          ["cpu", hclString(cpu!)],
          ["memory", hclString(String(memory))],
          ...(role ? [["task_role_arn", ref("aws_iam_role", role.id, "arn")] as Attribute] : []),
          ["tags", nameTag(task.id)],
        ]),
        "",
        "container_definitions = jsonencode([",
        "  {",
        ...alignedAttributes([
          ["name", hclString(task.id)],
          ["image", hclString(image!)],
          ["essential", "true"],
          ["portMappings", `[{ containerPort = ${port}, protocol = "tcp" }]`],
        ]).map((l) => `    ${l}`),
        "  }",
        "])",
      ]),
    );
  }

  // ECS services: every wiring choice must be stated in the architecture, none is picked here.
  for (const service of ofKind(model, "aws.ecs_service")) {
    const launchType = readString(service, "launch_type", true, refuse);
    const desired = readInteger(service, "desired_count", 0, 10_000, refuse);
    const tasks = targets(service, "uses", ["aws.ecs_task_definition", "aws.ecs_cluster", "aws.subnet"]);
    const groups = targets(service, "secured_by", ["aws.security_group"]);
    const task = tasks.filter((t) => t.kind === "aws.ecs_task_definition");
    const cluster = tasks.filter((t) => t.kind === "aws.ecs_cluster");
    const subnets = tasks.filter((t) => t.kind === "aws.subnet");

    let ok = launchType !== undefined && desired !== undefined;
    const require = (items: Resource[], what: string, exactlyOne: boolean) => {
      if (items.length === 0 || (exactlyOne && items.length > 1)) {
        refuse(
          service.id,
          items.length === 0
            ? `No ${what} is linked, and Atlas does not pick one.`
            : `${items.length} ${what}s are linked (${items.map((i) => i.id).join(", ")}); a service takes exactly one.`,
        );
        ok = false;
      }
    };
    if (launchType !== undefined && launchType !== "FARGATE") {
      refuse(service.id, `launch_type "${launchType}" is not supported; only FARGATE is.`);
      ok = false;
    }
    require(task, "task definition (uses)", true);
    require(cluster, "cluster (uses)", true);
    require(subnets, "subnet (uses)", false);
    // Without a security group Fargate silently falls back to the VPC default group, which is a choice Atlas must not make.
    require(groups, "security group (secured_by)", false);
    for (const placed of [...subnets, ...groups])
      if (placed.parentId !== service.parentId) {
        refuse(
          service.id,
          `${placed.id} is in a different VPC (${placed.parentId}) than the service (${service.parentId}).`,
        );
        ok = false;
      }
    if (!ok) continue;

    const attributes: Attribute[] = [
      ["name", prefixed(service.id)],
      ["cluster", ref("aws_ecs_cluster", cluster[0]!.id, "arn")],
      ["task_definition", ref("aws_ecs_task_definition", task[0]!.id, "arn")],
      ["desired_count", String(desired)],
      ["launch_type", hclString("FARGATE")],
      ["tags", nameTag(service.id)],
    ];
    blocks.push(
      block(`resource "aws_ecs_service" "${service.id}"`, [
        ...alignedAttributes(attributes),
        "",
        ...block(
          "network_configuration",
          alignedAttributes([
            ["subnets", hclList(subnets.map((s) => networkRef("subnet_ids", s.id)))],
            ["security_groups", hclList(groups.map((g) => networkRef("security_group_ids", g.id)))],
          ]),
        ),
      ]),
    );
  }

  return { main: file(blocks), refusals };
}

const OUTPUTS: {
  name: string;
  kind: (typeof COMPUTE_KINDS)[number];
  type: string;
  attribute: string;
  description: string;
}[] = [
  {
    name: "ecr_repository_urls",
    kind: "aws.ecr_repository",
    type: "aws_ecr_repository",
    attribute: "repository_url",
    description: "ECR repository URLs by Atlas resource id.",
  },
  {
    name: "iam_role_arns",
    kind: "aws.iam_role",
    type: "aws_iam_role",
    attribute: "arn",
    description: "IAM role ARNs by Atlas resource id.",
  },
  {
    name: "ecs_cluster_arns",
    kind: "aws.ecs_cluster",
    type: "aws_ecs_cluster",
    attribute: "arn",
    description: "ECS cluster ARNs by Atlas resource id.",
  },
  {
    name: "ecs_task_definition_arns",
    kind: "aws.ecs_task_definition",
    type: "aws_ecs_task_definition",
    attribute: "arn",
    description: "ECS task definition ARNs by Atlas resource id.",
  },
  {
    name: "ecs_service_names",
    kind: "aws.ecs_service",
    type: "aws_ecs_service",
    attribute: "name",
    description: "ECS service names by Atlas resource id.",
  },
];

/** Container images and ECS on Fargate. It sits on top of the network module for subnet and security group ids. */
export const computeModule: TemplateModule = {
  name: "compute",
  kinds: COMPUTE_KINDS,
  relationships: COMPUTE_RELATIONSHIPS,
  inputs: NETWORK_MODULE_INPUTS,
  render(model: ArchModel): RenderedModule {
    const { main, refusals } = renderCompute(model);
    return {
      main,
      outputs: OUTPUTS.map(({ name, kind, type, attribute, description }) => ({
        name,
        description,
        entries: ofKind(model, kind).map((r): Attribute => [r.id, ref(type, r.id, attribute)]),
      })),
      assumptions: [
        "A task definition's `assumes_role` role is written as `task_role_arn`. No execution role is written, because the architecture does not name one; pulling from a private ECR repository or writing logs needs one, so add it before applying.",
        "A task definition's `container_image` is written exactly as given. A `uses` link to an ECR repository does not change the image, and no container log configuration is written.",
        "Tasks use `awsvpc` networking and Fargate; `assign_public_ip` is left at the provider default (false), so tasks in public subnets have no public address.",
        "A service's `uses` links to subnets and `secured_by` links to security groups become its `network_configuration`; its VPC must match theirs.",
        "ECR repositories use the provider's default encryption and no lifecycle policy. ECR repository names are lowercased.",
        "IAM roles carry only the trust policy and the managed policy attachments listed in the architecture; inline policy actions are refused.",
      ],
      refusals,
    };
  },
};
