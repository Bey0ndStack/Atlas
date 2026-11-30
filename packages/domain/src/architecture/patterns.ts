import type { ArchitectureIR, Relationship, Resource } from "../ir/architecture-ir";
import { ARCHITECTURE_IR_VERSION } from "../ir/architecture-ir";
import type { ResourceKind } from "../ir/catalog";
import type { Provenance, Tracked } from "../ir/provenance";
import type { RequirementsIR } from "../ir/requirements-ir";
import { getTracked } from "../requirements/engine";

/**
 * Architecture pattern library (M3). Each pattern deterministically turns an approved Requirements IR into a
 * complete Architecture IR. Values the user stated are `specified`; every design choice is `proposed` with a
 * rationale (so high-impact ones need approval, ARCH-008); facts Atlas cannot know — e.g. the container image —
 * stay `unknown` and block generation (ARCH-006). Never `approved`: only users approve.
 */
export const PATTERN_IDS = ["ecs_fargate", "ec2_autoscaling", "eks"] as const;
export type PatternId = (typeof PATTERN_IDS)[number];

export type PatternInfo = {
  id: PatternId;
  name: string;
  summary: string;
  pros: string[];
  cons: string[];
  security: string[];
  operations: string[];
  notes: string[];
};

export const PATTERNS: Record<PatternId, PatternInfo> = {
  ecs_fargate: {
    id: "ecs_fargate",
    name: "ECS on Fargate behind an ALB",
    summary: "Containers on AWS-managed serverless compute; no servers or cluster nodes to patch.",
    pros: [
      "No EC2 instances to manage or patch",
      "Per-task scaling and isolation",
      "Native ALB, IAM and CloudWatch integration",
    ],
    cons: [
      "Higher per-vCPU price than EC2 at steady high load",
      "Less control over the host (no daemons, limited GPU)",
      "Fargate-specific limits on task size",
    ],
    security: [
      "Task-level IAM roles",
      "No SSH surface on hosts",
      "Private subnets for tasks; only the ALB is public",
    ],
    operations: [
      "Low operational effort",
      "Deployments via ECS service rolling updates",
      "Logs and metrics via CloudWatch Container Insights",
    ],
    notes: [],
  },
  ec2_autoscaling: {
    id: "ec2_autoscaling",
    name: "Docker on EC2 Auto Scaling behind an ALB",
    summary: "Containers on EC2 instances you control, scaled by an Auto Scaling group.",
    pros: [
      "Lowest compute cost at steady load (Reserved/Savings Plans apply)",
      "Full control over instances and the runtime",
      "Simple mental model for VM-experienced teams",
    ],
    cons: [
      "You patch and harden the AMI and Docker runtime",
      "Slower scaling (instance boot time)",
      "More configuration (launch template, user data)",
    ],
    security: [
      "Host hardening and patching are your responsibility",
      "Use SSM instead of SSH; no public IPs on instances",
      "Instance profile scoped to the app",
    ],
    operations: [
      "Medium operational effort",
      "AMI pipeline and rolling instance refresh needed",
      "Capacity planning matters more",
    ],
    notes: [
      "Container image delivery uses ECR and instance user data; deployment tooling is configured by your team.",
    ],
  },
  eks: {
    id: "eks",
    name: "Kubernetes on EKS with managed node groups",
    summary: "A managed Kubernetes control plane with EC2 worker nodes.",
    pros: [
      "Kubernetes ecosystem and portability",
      "Fine-grained scheduling and many workloads per cluster",
      "Strong scaling for large, multi-service systems",
    ],
    cons: [
      "Highest operational complexity (upgrades, add-ons, RBAC)",
      "Fixed control-plane cost per cluster",
      "Requires Kubernetes expertise on the team",
    ],
    security: [
      "Private API endpoint by default",
      "Pod identity / IRSA for least privilege",
      "More surface to secure (cluster RBAC, admission, network policies)",
    ],
    operations: [
      "High operational effort",
      "Kubernetes version upgrades every ~14 months",
      "Workload manifests are managed outside this Terraform in V1",
    ],
    notes: ["Only recommended when the team's operational maturity is high or scale clearly requires it."],
  },
};

type Ctx = {
  ir: RequirementsIR;
  rev: number;
  pattern: PatternId;
  resources: Resource[];
  relationships: Relationship[];
};

const known = (ir: RequirementsIR, path: string): unknown => {
  const t = getTracked(ir, path);
  return t && t.provenance.state !== "unknown" && t.provenance.state !== "rejected" ? t.value : undefined;
};

const proposed = (ctx: Ctx, rationale: string): Provenance => ({
  state: "proposed",
  source: { kind: "template", ref: `pattern:${ctx.pattern}` },
  rationale,
  evidence: [],
  revision: ctx.rev,
});
const unknownProv = (ctx: Ctx): Provenance => ({
  state: "unknown",
  source: { kind: "system", ref: `pattern:${ctx.pattern}` },
  evidence: [],
  revision: ctx.rev,
});
const p = <T>(ctx: Ctx, value: T, rationale: string): Tracked<T> => ({
  value,
  provenance: proposed(ctx, rationale),
});
const unk = (ctx: Ctx): Tracked<never> => ({ provenance: unknownProv(ctx) });

function add(
  ctx: Ctx,
  id: string,
  kind: ResourceKind,
  name: string,
  properties: Resource["properties"],
  parentId?: string,
) {
  ctx.resources.push({
    id,
    kind,
    name,
    ...(parentId ? { parentId } : {}),
    properties,
    provenance: proposed(ctx, `Part of the ${PATTERNS[ctx.pattern].name} pattern`),
  });
}
function rel(ctx: Ctx, type: Relationship["type"], from: string, to: string, port?: number) {
  ctx.relationships.push({
    id: `${from}-${type}-${to}`.replace(/_/g, "-"),
    type,
    from,
    to,
    ...(port
      ? { port: { value: port, provenance: proposed(ctx, "Standard port for this connection") } }
      : {}),
    provenance: proposed(ctx, "Required by the pattern"),
  });
}

/** Rule-based sizing tiers from expected users (documented in docs/ARCHITECTURE_IR.md §8). */
export function sizeTier(users: number | undefined): 0 | 1 | 2 {
  if (users === undefined || users <= 10_000) return 0;
  if (users <= 100_000) return 1;
  return 2;
}

export type PatternInput = {
  requirements: RequirementsIR;
  requirementsRevision: number;
  projectId: string;
  version: number;
};

export function buildPattern(pattern: PatternId, input: PatternInput): ArchitectureIR {
  const { requirements: ir } = input;
  const ctx: Ctx = { ir, rev: input.requirementsRevision, pattern, resources: [], relationships: [] };
  const availability = (known(ir, "availability.target") as string) ?? "high";
  const exposure = (known(ir, "security.publicExposure") as string) ?? "internet_facing";
  const classification = (known(ir, "data.classification") as string) ?? "internal";
  const stores = (known(ir, "data.stores") as string[] | undefined) ?? ["relational"];
  const users = known(ir, "traffic.expectedUsers") as number | undefined;
  const regions = known(ir, "cloud.regions") as string[] | undefined;
  const region = regions?.[0];
  const tier = sizeTier(users);
  const azCount = availability === "mission_critical" ? 3 : 2; // an ALB needs at least two AZs
  const natPerAz = availability !== "best_effort";
  const sensitive = classification === "confidential" || classification === "regulated";

  // Network
  add(ctx, "main_vpc", "aws.vpc", "Main VPC", {
    cidr_block: p(ctx, "10.0.0.0/16", "Room for public and private subnets in every AZ"),
  });
  add(ctx, "igw", "aws.internet_gateway", "Internet gateway", {}, "main_vpc");
  add(ctx, "public_rt", "aws.route_table", "Public routes", {}, "main_vpc");
  rel(ctx, "routes_via", "public_rt", "igw");
  const azs = ["a", "b", "c"].slice(0, azCount);
  azs.forEach((az, i) => {
    const azName = region ? `${region}${az}` : undefined;
    const azValue = azName ? p(ctx, azName, `AZ ${i + 1} of ${azCount} in ${region}`) : unk(ctx);
    add(
      ctx,
      `public_${az}`,
      "aws.subnet",
      `Public ${az.toUpperCase()}`,
      {
        cidr_block: p(ctx, `10.0.${i}.0/24`, "Public tier"),
        availability_zone: azValue,
        tier: p(ctx, "public", "Hosts the load balancer and NAT only"),
      },
      "main_vpc",
    );
    add(
      ctx,
      `private_${az}`,
      "aws.subnet",
      `Private ${az.toUpperCase()}`,
      {
        cidr_block: p(ctx, `10.0.${10 + i}.0/24`, "Private tier"),
        availability_zone: azValue,
        tier: p(ctx, "private", "Application and data tiers are not reachable from the internet"),
      },
      "main_vpc",
    );
    rel(ctx, "associated_with", "public_rt", `public_${az}`);
    if (natPerAz || i === 0)
      add(ctx, `nat_${az}`, "aws.nat_gateway", `NAT ${az.toUpperCase()}`, {}, `public_${az}`);
    const nat = natPerAz ? `nat_${az}` : "nat_a";
    if (natPerAz || i === 0)
      add(ctx, `private_rt_${az}`, "aws.route_table", `Private routes ${az.toUpperCase()}`, {}, "main_vpc");
    const rt = natPerAz ? `private_rt_${az}` : "private_rt_a";
    if (natPerAz || i === 0) rel(ctx, "routes_via", rt, nat);
    rel(ctx, "associated_with", rt, `private_${az}`);
  });

  // Edge
  add(
    ctx,
    "alb_sg",
    "aws.security_group",
    "Load balancer SG",
    {
      description: p(ctx, "HTTPS from clients to the load balancer", "Least-privilege ingress"),
      ingress_cidr_blocks: p(
        ctx,
        exposure === "internal_only" ? "10.0.0.0/16" : "0.0.0.0/0",
        exposure === "internal_only"
          ? "Only clients inside the VPC"
          : "Public clients reach the load balancer",
      ),
      ingress_ports: p(ctx, "443", "HTTPS only"),
    },
    "main_vpc",
  );
  add(
    ctx,
    "app_sg",
    "aws.security_group",
    "Application SG",
    { description: p(ctx, "Traffic from the load balancer only", "No direct client access") },
    "main_vpc",
  );
  add(
    ctx,
    "web_alb",
    "aws.alb",
    "Application load balancer",
    {
      scheme: p(
        ctx,
        exposure === "internal_only" ? "internal" : "internet-facing",
        `Public exposure requirement: ${exposure.replace(/_/g, " ")}`,
      ),
      listener_protocol: p(ctx, "HTTPS", "Encrypt traffic in transit; terminate TLS at the load balancer"),
    },
    "main_vpc",
  );
  rel(ctx, "secured_by", "web_alb", "alb_sg");
  azs.forEach((az) => rel(ctx, "uses", "web_alb", `public_${az}`));

  // Compute
  const cpu = (["512", "1024", "2048"] as const)[tier];
  const memory = [1024, 2048, 4096][tier]!;
  const instance =
    pattern === "eks"
      ? ["t3.large", "m6i.large", "m6i.xlarge"][tier]!
      : ["t3.medium", "m6i.large", "m6i.xlarge"][tier]!;
  const sizing = `Sized for ${users ? `${users.toLocaleString("en")} expected users` : "an unspecified user count"} (tier ${tier})`;
  let compute: string;
  if (pattern !== "eks")
    add(ctx, "app_images", "aws.ecr_repository", "Application images", {
      image_tag_mutability: p(ctx, "IMMUTABLE", "Immutable tags make deployments reproducible"),
      scan_on_push: p(ctx, true, "Scan images for known CVEs"),
    });
  if (pattern === "ecs_fargate") {
    add(ctx, "task_role", "aws.iam_role", "Task role", {
      trusted_service: p(ctx, "ecs-tasks.amazonaws.com", "Assumed by ECS tasks"),
    });
    add(ctx, "app_cluster", "aws.ecs_cluster", "App cluster", {
      container_insights: p(ctx, true, "Metrics and logs for operations"),
    });
    add(ctx, "app_task", "aws.ecs_task_definition", "App task", {
      cpu: p(ctx, cpu, sizing),
      memory: p(ctx, memory, sizing),
      container_image: unk(ctx),
      container_port: unk(ctx),
    });
    add(
      ctx,
      "app_service",
      "aws.ecs_service",
      "App service",
      {
        launch_type: p(ctx, "FARGATE", "Serverless containers"),
        desired_count: p(ctx, azCount, `One task per AZ (${azCount} AZs)`),
      },
      "main_vpc",
    );
    rel(ctx, "uses", "app_service", "app_task");
    rel(ctx, "uses", "app_service", "app_cluster");
    rel(ctx, "uses", "app_task", "app_images");
    rel(ctx, "assumes_role", "app_task", "task_role");
    compute = "app_service";
  } else if (pattern === "ec2_autoscaling") {
    add(ctx, "instance_role", "aws.iam_role", "Instance role", {
      trusted_service: p(ctx, "ec2.amazonaws.com", "Instance profile for the app hosts"),
    });
    add(
      ctx,
      "app_asg",
      "aws.autoscaling_group",
      "App instances",
      {
        instance_type: p(ctx, instance, sizing),
        min_size: p(ctx, azCount, "One instance per AZ"),
        max_size: p(ctx, azCount * 3, "Headroom for peaks"),
        desired_capacity: p(ctx, azCount, "One instance per AZ"),
        container_image: unk(ctx),
        container_port: unk(ctx),
      },
      "main_vpc",
    );
    rel(ctx, "uses", "app_asg", "app_images");
    rel(ctx, "assumes_role", "app_asg", "instance_role");
    compute = "app_asg";
  } else {
    add(ctx, "cluster_role", "aws.iam_role", "Cluster role", {
      trusted_service: p(ctx, "eks.amazonaws.com", "EKS control plane role"),
    });
    add(ctx, "node_role", "aws.iam_role", "Node role", {
      trusted_service: p(ctx, "ec2.amazonaws.com", "Worker node instance role"),
    });
    add(
      ctx,
      "app_cluster",
      "aws.eks_cluster",
      "EKS cluster",
      {
        kubernetes_version: p(ctx, "1.31", "A currently supported EKS version; confirm before approval"),
        endpoint_public_access: p(ctx, false, "Private Kubernetes API endpoint"),
      },
      "main_vpc",
    );
    add(
      ctx,
      "app_nodes",
      "aws.eks_node_group",
      "Worker nodes",
      {
        instance_type: p(ctx, instance, sizing),
        min_size: p(ctx, azCount, "One node per AZ"),
        max_size: p(ctx, azCount * 3, "Headroom for peaks"),
        desired_size: p(ctx, azCount, "One node per AZ"),
      },
      "main_vpc",
    );
    rel(ctx, "uses", "app_nodes", "app_cluster");
    rel(ctx, "assumes_role", "app_cluster", "cluster_role");
    rel(ctx, "assumes_role", "app_nodes", "node_role");
    rel(ctx, "secured_by", "app_cluster", "app_sg");
    azs.forEach((az) => rel(ctx, "uses", "app_cluster", `private_${az}`));
    compute = "app_nodes";
  }
  rel(ctx, "secured_by", compute, "app_sg");
  rel(ctx, "routes_to", "web_alb", compute, 8080);
  azs.forEach((az) => rel(ctx, "uses", compute, `private_${az}`));

  // Data
  if (stores.includes("relational")) {
    const dbClass = ["db.t4g.medium", "db.r6g.large", "db.r6g.xlarge"][tier]!;
    add(
      ctx,
      "db_sg",
      "aws.security_group",
      "Database SG",
      {
        description: p(
          ctx,
          "PostgreSQL from the application tier only",
          "Database is never reachable from the internet",
        ),
      },
      "main_vpc",
    );
    add(
      ctx,
      "app_db",
      "aws.rds_postgres",
      "App database",
      {
        engine_version: p(ctx, "16", "Current PostgreSQL major version on RDS"),
        instance_class: p(ctx, dbClass, sizing),
        allocated_storage_gb: p(ctx, [50, 100, 200][tier]!, sizing),
        multi_az: p(
          ctx,
          availability !== "best_effort",
          `Availability target: ${availability.replace(/_/g, " ")}`,
        ),
        publicly_accessible: p(ctx, false, "Databases stay private"),
        storage_encrypted: p(
          ctx,
          true,
          sensitive ? `Required for ${classification} data` : "Encryption at rest by default",
        ),
        backup_retention_days: p(
          ctx,
          availability === "mission_critical" ? 30 : 7,
          `Availability target: ${availability.replace(/_/g, " ")}`,
        ),
      },
      "main_vpc",
    );
    rel(ctx, "secured_by", "app_db", "db_sg");
    azs.forEach((az) => rel(ctx, "uses", "app_db", `private_${az}`));
    rel(ctx, "connects_to", compute, "app_db", 5432);
  }
  if (stores.includes("object")) {
    add(ctx, "app_assets", "aws.s3_bucket", "Application assets", {
      versioning: p(ctx, true, "Recover from accidental overwrites"),
      block_public_access: p(ctx, true, "Objects are served through the app, not publicly"),
      encryption: p(
        ctx,
        sensitive ? "SSE-KMS" : "SSE-S3",
        sensitive ? `KMS keys for ${classification} data` : "Default server-side encryption",
      ),
    });
    rel(ctx, "connects_to", compute, "app_assets");
  }

  return {
    schemaVersion: ARCHITECTURE_IR_VERSION,
    projectId: input.projectId,
    version: input.version,
    requirementsRevision: input.requirementsRevision,
    provider: {
      name: "aws",
      region: region
        ? {
            value: region,
            provenance: {
              state: "specified",
              source: { kind: "user", ref: `requirements:${input.requirementsRevision}` },
              evidence: [],
              revision: input.requirementsRevision,
            },
          }
        : { provenance: unknownProv(ctx) },
      terraformProviderConstraint: "~> 6.0",
    },
    resources: ctx.resources,
    relationships: ctx.relationships,
    assumptions: [],
    overrides: [],
    decisions: [
      {
        id: "compute_platform",
        title: "Compute platform",
        options: PATTERN_IDS.map((id) => PATTERNS[id].name),
        chosen: PATTERNS[pattern].name,
        rationale: PATTERNS[pattern].summary,
        provenance: proposed(ctx, "Alternative generated from the pattern library"),
      },
    ],
  };
}
