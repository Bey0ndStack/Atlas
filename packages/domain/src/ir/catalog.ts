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
  "aws.ecr_repository",
  "aws.autoscaling_group",
  "aws.eks_cluster",
  "aws.eks_node_group",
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
    properties: {
      description: str("Purpose of this group"),
      ingress_cidr_blocks: str("Comma-separated source CIDRs allowed inbound, e.g. 0.0.0.0/0", false),
      ingress_ports: str("Comma-separated inbound ports or ranges, e.g. 443 or 0-65535", false),
    },
  },
  "aws.alb": {
    label: "Application Load Balancer",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: {
      scheme: oneOf(["internet-facing", "internal"], "Exposure of the load balancer", true),
      listener_protocol: {
        type: "enum",
        values: ["HTTP", "HTTPS"],
        required: false,
        highImpact: true,
        description: "Protocol clients use to reach the load balancer",
      },
    },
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
        ["ecs-tasks.amazonaws.com", "ec2.amazonaws.com", "eks.amazonaws.com"],
        "Service principal allowed to assume the role",
        true,
      ),
      policy_actions: str(
        "Comma-separated IAM actions granted by the inline policy, e.g. s3:GetObject",
        false,
      ),
      managed_policy_arns: str("Comma-separated managed policy ARNs attached to the role", false),
    },
  },
  "aws.ecr_repository": {
    label: "ECR repository",
    parents: [],
    parentRequired: false,
    properties: {
      image_tag_mutability: oneOf(["MUTABLE", "IMMUTABLE"], "Whether tags can be overwritten", true),
      scan_on_push: bool("Vulnerability scan on push", true),
    },
  },
  "aws.autoscaling_group": {
    label: "EC2 Auto Scaling group",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: {
      instance_type: { ...str("e.g. t3.medium"), highImpact: true },
      min_size: num("Minimum instances"),
      max_size: num("Maximum instances"),
      desired_capacity: { ...num("Instances running normally"), highImpact: true },
      container_image: str("Image the instances run; supplied by the user, never invented"),
      container_port: num("Port the container listens on"),
    },
  },
  "aws.eks_cluster": {
    label: "EKS cluster",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: {
      kubernetes_version: str("e.g. 1.31"),
      endpoint_public_access: bool("Kubernetes API reachable from the internet", true),
    },
  },
  "aws.eks_node_group": {
    label: "EKS managed node group",
    parents: ["aws.vpc"],
    parentRequired: true,
    properties: {
      instance_type: { ...str("e.g. t3.large"), highImpact: true },
      min_size: num("Minimum nodes"),
      max_size: num("Maximum nodes"),
      desired_size: { ...num("Nodes running normally"), highImpact: true },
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
  routes_to: [
    ["aws.alb", "aws.ecs_service"],
    ["aws.alb", "aws.autoscaling_group"],
    ["aws.alb", "aws.eks_node_group"],
  ],
  connects_to: [
    ["aws.ecs_service", "aws.rds_postgres"],
    ["aws.ecs_service", "aws.s3_bucket"],
    ["aws.autoscaling_group", "aws.rds_postgres"],
    ["aws.autoscaling_group", "aws.s3_bucket"],
    ["aws.eks_node_group", "aws.rds_postgres"],
    ["aws.eks_node_group", "aws.s3_bucket"],
  ],
  uses: [
    ["aws.ecs_service", "aws.ecs_task_definition"],
    ["aws.ecs_service", "aws.ecs_cluster"],
    ["aws.ecs_service", "aws.subnet"],
    ["aws.alb", "aws.subnet"],
    ["aws.rds_postgres", "aws.subnet"],
    ["aws.ecs_task_definition", "aws.ecr_repository"],
    ["aws.autoscaling_group", "aws.subnet"],
    ["aws.autoscaling_group", "aws.ecr_repository"],
    ["aws.eks_cluster", "aws.subnet"],
    ["aws.eks_node_group", "aws.eks_cluster"],
    ["aws.eks_node_group", "aws.subnet"],
  ],
  secured_by: [
    ["aws.alb", "aws.security_group"],
    ["aws.ecs_service", "aws.security_group"],
    ["aws.rds_postgres", "aws.security_group"],
    ["aws.autoscaling_group", "aws.security_group"],
    ["aws.eks_cluster", "aws.security_group"],
    ["aws.eks_node_group", "aws.security_group"],
  ],
  assumes_role: [
    ["aws.ecs_task_definition", "aws.iam_role"],
    ["aws.autoscaling_group", "aws.iam_role"],
    ["aws.eks_cluster", "aws.iam_role"],
    ["aws.eks_node_group", "aws.iam_role"],
  ],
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

/** Relationship types the catalog allows from one kind to another, most specific first (`depends_on` last). */
export function allowedRelationshipTypes(from: ResourceKind, to: ResourceKind): RelationshipType[] {
  const types = RELATIONSHIP_TYPES.filter((t) => relationshipAllowed(t, from, to));
  return [...types.filter((t) => t !== "depends_on"), ...types.filter((t) => t === "depends_on")];
}
