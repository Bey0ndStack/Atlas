/**
 * MVP AWS resource catalog (docs/TERRAFORM_GENERATION.md §2). The catalog is the allow-list: a
 * resource kind, property or relationship not described here cannot enter an Architecture IR.
 */
export const RESOURCE_KINDS = [
  "aws.vpc",
  "aws.subnet",
  "aws.route_table",
  "aws.internet_gateway",
  "aws.nat_gateway",
  "aws.security_group",
  "aws.alb",
  "aws.ecs_cluster",
  "aws.ecs_service",
  "aws.ecs_task_definition",
  "aws.rds_postgres",
  "aws.s3_bucket",
  "aws.iam_role",
] as const;
export type ResourceKind = (typeof RESOURCE_KINDS)[number];

export type PropertySpec = {
  type: "string" | "number" | "boolean" | "enum";
  values?: readonly string[];
  /** Must be resolved (specified/approved) before Terraform can be generated. */
  required: boolean;
  /** Security/cost/availability-relevant: an AI-proposed or inferred value needs explicit user approval. */
  highImpact?: boolean;
  description: string;
};

export type KindSpec = {
  label: string;
  /** Kinds this resource may be placed inside via `parentId`. Empty = top-level only. */
  parents: readonly ResourceKind[];
  parentRequired: boolean;
  properties: Record<string, PropertySpec>;
};

const str = (description: string, required = true): PropertySpec => ({
  type: "string",
  required,
  description,
});
const num = (description: string, required = true): PropertySpec => ({
  type: "number",
  required,
  description,
});
const bool = (description: string, highImpact = false): PropertySpec => ({
  type: "boolean",
  required: true,
  highImpact,
  description,
});
const oneOf = (values: readonly string[], description: string, highImpact = false): PropertySpec => ({
  type: "enum",
  values,
  required: true,
  highImpact,
  description,
});

export const CATALOG: Record<ResourceKind, KindSpec> = {
  "aws.vpc": {
    label: "VPC",
    parents: [],
    parentRequired: false,
    properties: { cidr_block: str("IPv4 CIDR, e.g. 10.0.0.0/16") },
  },
  "aws.subnet": {
    label: "Subnet",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: {
      cidr_block: str("IPv4 CIDR within the VPC"),
      availability_zone: str("e.g. eu-west-1a"),
      tier: oneOf(["public", "private"], "Public subnets route to an internet gateway", true),
    },
  },
  "aws.route_table": { label: "Route table", parents: ["aws.vpc"], parentRequired: true, properties: {} },
  "aws.internet_gateway": {
    label: "Internet gateway",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: {},
  },
  "aws.nat_gateway": { label: "NAT gateway", parents: ["aws.subnet"], parentRequired: true, properties: {} },
  "aws.security_group": {
    label: "Security group",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: { description: str("Purpose of this group") },
  },
  "aws.alb": {
    label: "Application Load Balancer",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: { scheme: oneOf(["internet-facing", "internal"], "Exposure of the load balancer", true) },
  },
  "aws.ecs_cluster": {
    label: "ECS cluster",
    parents: [],
    parentRequired: false,
    properties: { container_insights: bool("CloudWatch Container Insights") },
  },
  "aws.ecs_service": {
    label: "ECS service",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: {
      launch_type: oneOf(["FARGATE"], "Only Fargate is supported in the MVP"),
      desired_count: { ...num("Number of running tasks"), highImpact: true },
    },
  },
  "aws.ecs_task_definition": {
    label: "ECS task definition",
    parents: [],
    parentRequired: false,
    properties: {
      cpu: oneOf(["256", "512", "1024", "2048", "4096"], "Fargate CPU units"),
      memory: num("MiB, must be valid for the chosen CPU"),
      container_image: str("Image reference; supplied by the user, never invented"),
      container_port: num("Port the container listens on"),
    },
  },
  "aws.rds_postgres": {
    label: "RDS PostgreSQL",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: {
      engine_version: str("Major version, e.g. 16"),
      instance_class: { ...str("e.g. db.t4g.medium"), highImpact: true },
      allocated_storage_gb: num("Initial storage in GiB"),
      multi_az: bool("Standby in a second AZ", true),
      publicly_accessible: bool("Reachable from the internet", true),
      storage_encrypted: bool("Encryption at rest", true),
      backup_retention_days: num("0 disables automated backups"),
    },
  },
  "aws.s3_bucket": {
    label: "S3 bucket",
    parents: [],
    parentRequired: false,
    properties: {
      versioning: bool("Object versioning"),
      block_public_access: bool("All four S3 Block Public Access settings", true),
      encryption: oneOf(["SSE-S3", "SSE-KMS"], "Server-side encryption", true),
    },
  },
  "aws.iam_role": {
    label: "IAM role",
    parents: [],
    parentRequired: false,
    properties: {
      trusted_service: oneOf(
        ["ecs-tasks.amazonaws.com"],
        "Service principal allowed to assume the role",
        true,
      ),
    },
  },
};

export const RELATIONSHIP_TYPES = [
  "routes_to",
  "connects_to",
  "uses",
  "secured_by",
  "assumes_role",
  "associated_with",
  "routes_via",
  "depends_on",
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

type Pair = readonly [ResourceKind | "*", ResourceKind | "*"];

/** Typed relationships: a diagram edge is only valid if its (type, from, to) is listed here. */
export const RELATIONSHIP_RULES: Record<RelationshipType, readonly Pair[]> = {
  routes_to: [["aws.alb", "aws.ecs_service"]],
  connects_to: [
    ["aws.ecs_service", "aws.rds_postgres"],
    ["aws.ecs_service", "aws.s3_bucket"],
  ],
  uses: [
    ["aws.ecs_service", "aws.ecs_task_definition"],
    ["aws.ecs_service", "aws.ecs_cluster"],
    ["aws.ecs_service", "aws.subnet"],
    ["aws.alb", "aws.subnet"],
    ["aws.rds_postgres", "aws.subnet"],
  ],
  secured_by: [
    ["aws.alb", "aws.security_group"],
    ["aws.ecs_service", "aws.security_group"],
    ["aws.rds_postgres", "aws.security_group"],
  ],
  assumes_role: [["aws.ecs_task_definition", "aws.iam_role"]],
  associated_with: [["aws.route_table", "aws.subnet"]],
  routes_via: [
    ["aws.route_table", "aws.internet_gateway"],
    ["aws.route_table", "aws.nat_gateway"],
  ],
  depends_on: [["*", "*"]],
};

export function relationshipAllowed(type: RelationshipType, from: ResourceKind, to: ResourceKind): boolean {
  return RELATIONSHIP_RULES[type].some(([f, t]) => (f === "*" || f === from) && (t === "*" || t === to));
}
