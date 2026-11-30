import { z } from "zod";
import { provenanceSchema, tracked, type Tracked } from "./provenance";

/**
 * Requirements IR v0 — WHAT the user wants, with no implementation choices (docs/REQUIREMENTS_IR.md).
 * The Architecture IR (HOW) is derived from an approved revision of this document.
 */
export const REQUIREMENTS_IR_VERSION = "atlas.requirements/v0" as const;

const id = z.string().regex(/^[a-z][a-z0-9_-]{0,62}$/, "ids are lower-case slugs");

export const requirementsIrSchema = z.object({
  schemaVersion: z.literal(REQUIREMENTS_IR_VERSION),
  projectId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  workload: z.object({
    summary: tracked(z.string().min(1).max(4000)),
    type: tracked(
      z.enum(["web_application", "api", "data_pipeline", "batch", "static_site", "event_driven", "other"]),
    ),
  }),
  cloud: z.object({
    provider: tracked(z.literal("aws")),
    regions: tracked(
      z
        .array(z.string().regex(/^[a-z]{2}(-[a-z]+)+-\d$/))
        .min(1)
        .max(5),
    ),
  }),
  traffic: z.object({
    expectedUsers: tracked(z.number().int().positive()),
    peakRequestsPerSecond: tracked(z.number().positive()),
    pattern: tracked(z.enum(["steady", "daily_peaks", "spiky", "seasonal", "unknown_pattern"])),
  }),
  availability: z.object({
    target: tracked(z.enum(["best_effort", "high", "mission_critical"])),
    rtoMinutes: tracked(z.number().int().nonnegative()),
    rpoMinutes: tracked(z.number().int().nonnegative()),
  }),
  data: z.object({
    stores: tracked(
      z.array(z.enum(["relational", "key_value", "document", "object", "search", "cache"])).max(10),
    ),
    classification: tracked(z.enum(["public", "internal", "confidential", "regulated"])),
  }),
  security: z.object({
    compliance: tracked(z.array(z.string().min(1).max(40)).max(20)),
    publicExposure: tracked(z.enum(["internet_facing", "internal_only", "mixed"])),
  }),
  budget: z.object({
    monthlyUsdMax: tracked(z.number().positive()),
    priority: tracked(z.enum(["minimize_cost", "balanced", "maximize_resilience"])),
  }),
  preferences: z.object({
    compute: tracked(z.enum(["containers", "serverless", "virtual_machines", "no_preference"])),
    teamOpsMaturity: tracked(z.enum(["low", "medium", "high"])),
    iac: tracked(z.literal("terraform")),
  }),
  constraints: z
    .array(z.object({ id, text: z.string().min(1).max(1000), provenance: provenanceSchema }))
    .max(100)
    .default([]),
  openQuestions: z
    .array(
      z.object({
        id,
        /** Dotted path of the requirement this question resolves, e.g. "traffic.expectedUsers". */
        field: z.string().min(1).max(100),
        question: z.string().min(1).max(500),
        priority: z.enum(["critical", "important", "nice_to_have"]),
        status: z.enum(["open", "answered", "dismissed"]),
      }),
    )
    .max(100)
    .default([]),
});

export type RequirementsIR = z.infer<typeof requirementsIrSchema>;

/**
 * Requirements that must not be unknown before architecture alternatives are generated.
 * Ordered by how much they change the design.
 */
export const CRITICAL_REQUIREMENTS = [
  { path: "workload.type", question: "What kind of system is this (web app, API, data pipeline, …)?" },
  { path: "cloud.regions", question: "Which AWS region(s) should this run in?" },
  {
    path: "traffic.expectedUsers",
    question: "Roughly how many users do you expect at launch and in a year?",
  },
  {
    path: "availability.target",
    question: "How critical is uptime — is an outage of a few hours acceptable?",
  },
  {
    path: "data.classification",
    question: "What kind of data will it store (public, internal, confidential, regulated)?",
  },
  {
    path: "security.publicExposure",
    question: "Should it be reachable from the internet, or internal only?",
  },
  {
    path: "budget.priority",
    question: "Should the design favor lower cost, balance, or maximum resilience?",
  },
  {
    path: "preferences.compute",
    question: "Do you prefer containers, serverless, or virtual machines — or no preference?",
  },
] as const;

export type MissingRequirement = { path: string; question: string; state: "unknown" | "rejected" };

function at(ir: RequirementsIR, path: string): Tracked<unknown> | undefined {
  return path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], ir) as
    Tracked<unknown> | undefined;
}

/** Deterministic missing-information detection over the critical requirement set. */
export function findMissingRequirements(ir: RequirementsIR): MissingRequirement[] {
  const missing: MissingRequirement[] = [];
  for (const { path, question } of CRITICAL_REQUIREMENTS) {
    const state = at(ir, path)?.provenance.state;
    if (state === "unknown" || state === "rejected") missing.push({ path, question, state });
  }
  return missing;
}
