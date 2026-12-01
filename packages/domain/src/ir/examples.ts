import type { ArchitectureIRInput } from "./architecture-ir";
import type { Provenance } from "./provenance";
import type { RequirementsIR } from "./requirements-ir";

const user = (revision = 1): Provenance => ({
  state: "specified",
  source: { kind: "user", ref: "msg_1" },
  evidence: [],
  revision,
});
const approved = (revision = 1): Provenance => ({
  state: "approved",
  source: { kind: "ai", ref: "proposal_1" },
  evidence: [],
  decidedBy: "user_demo",
  decidedAt: "2026-11-30T08:00:00.000Z",
  revision,
});
const unknown = (revision = 1): Provenance => ({
  state: "unknown",
  source: { kind: "system" },
  evidence: [],
  revision,
});

/** Reference design: containerized web app on ECS Fargate behind an ALB, RDS PostgreSQL in private subnets. */
export function exampleArchitecture(): ArchitectureIRInput {
  return {
    schemaVersion: "atlas.architecture/v0",
    projectId: "example",
    version: 1,
    requirementsRevision: 1,
    provider: {
      name: "aws",
      region: { value: "eu-west-1", provenance: user() },
      terraformProviderConstraint: "~> 6.0",
    },
    resources: [
      {
        id: "main_vpc",
        kind: "aws.vpc",
        name: "Main VPC",
        properties: { cidr_block: { value: "10.0.0.0/16", provenance: approved() } },
        provenance: approved(),
      },
      {
        id: "public_a",
        kind: "aws.subnet",
        name: "Public A",
        parentId: "main_vpc",
        properties: {
          cidr_block: { value: "10.0.0.0/24", provenance: approved() },
          availability_zone: { value: "eu-west-1a", provenance: approved() },
          tier: { value: "public", provenance: approved() },
        },
        provenance: approved(),
      },
      {
        id: "private_a",
        kind: "aws.subnet",
        name: "Private A",
        parentId: "main_vpc",
        properties: {
          cidr_block: { value: "10.0.10.0/24", provenance: approved() },
          availability_zone: { value: "eu-west-1a", provenance: approved() },
          tier: { value: "private", provenance: approved() },
        },
        provenance: approved(),
      },
      {
        id: "public_b",
        kind: "aws.subnet",
        name: "Public B",
        parentId: "main_vpc",
        properties: {
          cidr_block: { value: "10.0.1.0/24", provenance: approved() },
          availability_zone: { value: "eu-west-1b", provenance: approved() },
          tier: { value: "public", provenance: approved() },
        },
        provenance: approved(),
      },
      {
        id: "private_b",
        kind: "aws.subnet",
        name: "Private B",
        parentId: "main_vpc",
        properties: {
          cidr_block: { value: "10.0.11.0/24", provenance: approved() },
          availability_zone: { value: "eu-west-1b", provenance: approved() },
          tier: { value: "private", provenance: approved() },
        },
        provenance: approved(),
      },
      {
        id: "igw",
        kind: "aws.internet_gateway",
        name: "Internet gateway",
        parentId: "main_vpc",
        properties: {},
        provenance: approved(),
      },
      {
        id: "nat_a",
        kind: "aws.nat_gateway",
        name: "NAT A",
        parentId: "public_a",
        properties: {},
        provenance: approved(),
      },
      {
        id: "nat_b",
        kind: "aws.nat_gateway",
        name: "NAT B",
        parentId: "public_b",
        properties: {},
        provenance: approved(),
      },
      {
        id: "public_rt",
        kind: "aws.route_table",
        name: "Public routes",
        parentId: "main_vpc",
        properties: {},
        provenance: approved(),
      },
      {
        id: "private_rt_a",
        kind: "aws.route_table",
        name: "Private routes A",
        parentId: "main_vpc",
        properties: {},
        provenance: approved(),
      },
      {
        id: "private_rt_b",
        kind: "aws.route_table",
        name: "Private routes B",
        parentId: "main_vpc",
        properties: {},
        provenance: approved(),
      },
      {
        id: "web_alb",
        kind: "aws.alb",
        name: "Web ALB",
        parentId: "main_vpc",
        properties: {
          scheme: { value: "internet-facing", provenance: approved() },
          listener_protocol: { value: "HTTPS", provenance: approved() },
        },
        provenance: approved(),
      },
      {
        id: "app_cluster",
        kind: "aws.ecs_cluster",
        name: "App cluster",
        properties: { container_insights: { value: true, provenance: approved() } },
        provenance: approved(),
      },
      {
        id: "app_task",
        kind: "aws.ecs_task_definition",
        name: "App task",
        properties: {
          cpu: { value: "512", provenance: approved() },
          memory: { value: 1024, provenance: approved() },
          container_image: { value: "public.ecr.aws/nginx/nginx:stable", provenance: user() },
          container_port: { value: 8080, provenance: user() },
        },
        provenance: approved(),
      },
      {
        id: "app_service",
        kind: "aws.ecs_service",
        name: "App service",
        parentId: "main_vpc",
        properties: {
          launch_type: { value: "FARGATE", provenance: approved() },
          desired_count: { value: 2, provenance: approved() },
        },
        provenance: approved(),
      },
      {
        id: "app_db",
        kind: "aws.rds_postgres",
        name: "App database",
        parentId: "main_vpc",
        properties: {
          engine_version: { value: "16", provenance: approved() },
          instance_class: { value: "db.t4g.medium", provenance: approved() },
          allocated_storage_gb: { value: 50, provenance: approved() },
          multi_az: { value: true, provenance: approved() },
          publicly_accessible: { value: false, provenance: approved() },
          storage_encrypted: { value: true, provenance: approved() },
          backup_retention_days: { value: 7, provenance: approved() },
        },
        provenance: approved(),
      },
    ],
    relationships: [
      {
        id: "alb_to_service",
        type: "routes_to",
        from: "web_alb",
        to: "app_service",
        port: { value: 8080, provenance: approved() },
        provenance: approved(),
      },
      {
        id: "service_to_db",
        type: "connects_to",
        from: "app_service",
        to: "app_db",
        port: { value: 5432, provenance: approved() },
        provenance: approved(),
      },
      { id: "service_task", type: "uses", from: "app_service", to: "app_task", provenance: approved() },
      { id: "service_cluster", type: "uses", from: "app_service", to: "app_cluster", provenance: approved() },
      { id: "service_subnet", type: "uses", from: "app_service", to: "private_a", provenance: approved() },
      { id: "service_subnet_b", type: "uses", from: "app_service", to: "private_b", provenance: approved() },
      { id: "alb_subnet", type: "uses", from: "web_alb", to: "public_a", provenance: approved() },
      { id: "alb_subnet_b", type: "uses", from: "web_alb", to: "public_b", provenance: approved() },
      { id: "db_subnet", type: "uses", from: "app_db", to: "private_a", provenance: approved() },
      { id: "db_subnet_b", type: "uses", from: "app_db", to: "private_b", provenance: approved() },
      { id: "public_rt_igw", type: "routes_via", from: "public_rt", to: "igw", provenance: approved() },
      {
        id: "public_rt_a",
        type: "associated_with",
        from: "public_rt",
        to: "public_a",
        provenance: approved(),
      },
      {
        id: "public_rt_b",
        type: "associated_with",
        from: "public_rt",
        to: "public_b",
        provenance: approved(),
      },
      {
        id: "private_rt_a_nat",
        type: "routes_via",
        from: "private_rt_a",
        to: "nat_a",
        provenance: approved(),
      },
      {
        id: "private_rt_b_nat",
        type: "routes_via",
        from: "private_rt_b",
        to: "nat_b",
        provenance: approved(),
      },
      {
        id: "private_rt_a_assoc",
        type: "associated_with",
        from: "private_rt_a",
        to: "private_a",
        provenance: approved(),
      },
      {
        id: "private_rt_b_assoc",
        type: "associated_with",
        from: "private_rt_b",
        to: "private_b",
        provenance: approved(),
      },
    ],
    assumptions: [],
    decisions: [
      {
        id: "compute_platform",
        title: "Container platform",
        options: ["ECS Fargate", "Amazon EKS", "EC2 with Docker"],
        chosen: "ECS Fargate",
        rationale: "Lowest operational overhead for a small team; no Kubernetes requirement.",
        provenance: approved(),
      },
    ],
  };
}

/** The e-commerce prompt from the PRD, after extraction: some facts known, the rest explicitly unknown. */
export function exampleRequirements(): RequirementsIR {
  return {
    schemaVersion: "atlas.requirements/v0",
    projectId: "example",
    revision: 1,
    workload: {
      summary: { value: "E-commerce application", provenance: user() },
      type: { value: "web_application", provenance: user() },
    },
    cloud: { provider: { value: "aws", provenance: user() }, regions: { provenance: unknown() } },
    traffic: {
      expectedUsers: { value: 50000, provenance: user() },
      peakRequestsPerSecond: { provenance: unknown() },
      pattern: { provenance: unknown() },
    },
    availability: {
      target: { value: "high", provenance: user() },
      rtoMinutes: { provenance: unknown() },
      rpoMinutes: { provenance: unknown() },
    },
    data: {
      stores: {
        value: ["relational"],
        provenance: {
          state: "inferred",
          source: { kind: "ai" },
          rationale: "E-commerce orders and inventory are typically relational.",
          evidence: [],
          revision: 1,
        },
      },
      classification: { provenance: unknown() },
    },
    security: {
      compliance: { provenance: unknown() },
      publicExposure: { value: "internet_facing", provenance: user() },
    },
    budget: { monthlyUsdMax: { provenance: unknown() }, priority: { value: "balanced", provenance: user() } },
    preferences: {
      compute: { value: "containers", provenance: user() },
      teamOpsMaturity: { provenance: unknown() },
      iac: { value: "terraform", provenance: user() },
    },
    constraints: [],
    openQuestions: [],
  };
}
