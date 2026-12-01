import { z } from "zod";
import { RELATIONSHIP_TYPES, RESOURCE_KINDS } from "./catalog";
import { provenanceSchema, tracked } from "./provenance";

/**
 * Architecture IR v0 — the single source of truth for the diagram, validator and Terraform
 * generator (docs/ARCHITECTURE_IR.md). Property values are validated against the catalog by
 * validateArchitecture(); the schema here enforces shape and provenance.
 */
export const ARCHITECTURE_IR_VERSION = "atlas.architecture/v0" as const;

const resourceId = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,62}$/, "resource ids are snake_case and become Terraform names");
const propertyValue = z.union([z.string().max(500), z.number(), z.boolean()]);

export const resourceSchema = z.object({
  id: resourceId,
  kind: z.enum(RESOURCE_KINDS),
  name: z.string().min(1).max(120),
  /** Containment (subnet in VPC, service in VPC, …). Validated against the catalog. */
  parentId: resourceId.optional(),
  properties: z.record(z.string().regex(/^[a-z][a-z0-9_]*$/), tracked(propertyValue)).default({}),
  /** Whether this resource itself is part of the design (proposed by AI, approved, rejected). */
  provenance: provenanceSchema,
  /** Diagram layout only; never affects validation or generation. */
  layout: z.object({ x: z.number(), y: z.number() }).optional(),
});

export const relationshipSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_-]{0,80}$/),
  type: z.enum(RELATIONSHIP_TYPES),
  from: resourceId,
  to: resourceId,
  port: tracked(z.number().int().min(1).max(65535)).optional(),
  provenance: provenanceSchema,
});

export const assumptionSchema = z.object({
  id: z.string().min(1).max(80),
  statement: z.string().min(1).max(1000),
  /** Requirement paths or resource ids this assumption affects. */
  affects: z.array(z.string().max(120)).max(50).default([]),
  provenance: provenanceSchema,
});

export const decisionSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(200),
  options: z.array(z.string().min(1).max(200)).min(1).max(10),
  chosen: z.string().max(200).optional(),
  rationale: z.string().max(4000).optional(),
  provenance: provenanceSchema,
});

export const architectureIrSchema = z.object({
  schemaVersion: z.literal(ARCHITECTURE_IR_VERSION),
  projectId: z.string().min(1),
  /** Monotonic architecture version. Every approved change produces a new version. */
  version: z.number().int().positive(),
  /** Requirements IR revision this architecture was derived from. */
  requirementsRevision: z.number().int().nonnegative(),
  provider: z.object({
    name: z.literal("aws"),
    region: tracked(z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/)),
    /** Terraform AWS provider constraint the generator targets. */
    terraformProviderConstraint: z.string().default("~> 6.0"),
  }),
  resources: z.array(resourceSchema).max(500),
  relationships: z.array(relationshipSchema).max(2000).default([]),
  assumptions: z.array(assumptionSchema).max(200).default([]),
  decisions: z.array(decisionSchema).max(200).default([]),
  /**
   * Explicit, reasoned acceptance of overridable findings (M5). An override applies only while the rule version
   * and the finding's evidence are unchanged; otherwise it is reported as stale and the finding blocks again.
   */
  overrides: z
    .array(
      z.object({
        findingId: z.string().min(1).max(200),
        ruleId: z.string().regex(/^[A-Z]+-\d{3}$/),
        ruleVersion: z.number().int().positive(),
        evidenceHash: z.string().min(1).max(100),
        reason: z.string().min(10).max(2000),
        by: z.string().min(1).max(100),
        at: z.iso.datetime(),
      }),
    )
    .max(500)
    .default([]),
});

export type ArchitectureIR = z.infer<typeof architectureIrSchema>;
export type ArchitectureIRInput = z.input<typeof architectureIrSchema>;
export type Resource = z.infer<typeof resourceSchema>;
export type Relationship = z.infer<typeof relationshipSchema>;
