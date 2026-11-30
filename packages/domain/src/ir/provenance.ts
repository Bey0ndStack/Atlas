import { z } from "zod";

/**
 * Decision states (docs/ARCHITECTURE_IR.md §2). "unknown" is a first-class state: it must never be
 * represented as false, null-as-default, or a silently filled value.
 */
export const DECISION_STATES = [
  "specified",
  "inferred",
  "unknown",
  "proposed",
  "approved",
  "rejected",
] as const;
export const decisionStateSchema = z.enum(DECISION_STATES);
export type DecisionState = z.infer<typeof decisionStateSchema>;

export const sourceSchema = z.object({
  /** Who or what supplied the value. */
  kind: z.enum(["user", "ai", "document", "template", "system"]),
  /** e.g. a conversation message id, document id, or template id. */
  ref: z.string().max(200).optional(),
});

export const evidenceSchema = z.object({
  /** Knowledge-base document id or URL (Milestone 5). */
  documentRef: z.string().max(500),
  /** Version of the referenced document or provider schema, when known. */
  documentVersion: z.string().max(100).optional(),
  note: z.string().max(1000).optional(),
});

export const provenanceSchema = z
  .object({
    state: decisionStateSchema,
    source: sourceSchema,
    /** Required for inferred values: why the system believes this. */
    rationale: z.string().max(2000).optional(),
    evidence: z.array(evidenceSchema).max(20).default([]),
    /** User id that approved or rejected. Required for approved / rejected. */
    decidedBy: z.string().max(100).optional(),
    decidedAt: z.iso.datetime().optional(),
    /** IR revision/version in which this state was set. */
    revision: z.number().int().nonnegative(),
  })
  .superRefine((p, ctx) => {
    if ((p.state === "approved" || p.state === "rejected") && (!p.decidedBy || !p.decidedAt)) {
      ctx.addIssue({
        code: "custom",
        path: ["decidedBy"],
        message: `${p.state} values must record decidedBy and decidedAt`,
      });
    }
    if (p.state === "inferred" && !p.rationale) {
      ctx.addIssue({
        code: "custom",
        path: ["rationale"],
        message: "inferred values must explain their rationale",
      });
    }
    if (p.state === "specified" && p.source.kind !== "user" && p.source.kind !== "document") {
      ctx.addIssue({
        code: "custom",
        path: ["source"],
        message: "only users or documents can specify a value",
      });
    }
    if (p.state === "approved" && p.source.kind !== "user" && !p.decidedBy) {
      ctx.addIssue({ code: "custom", path: ["decidedBy"], message: "approval requires a user decision" });
    }
  });
export type Provenance = z.infer<typeof provenanceSchema>;

/**
 * A value with provenance. When state is "unknown", `value` MUST be absent; otherwise it is required.
 * This makes "we don't know yet" impossible to confuse with a default.
 */
export function tracked<T extends z.ZodType>(value: T) {
  return z.object({ value: value.optional(), provenance: provenanceSchema }).superRefine((t, ctx) => {
    const unknown = t.provenance.state === "unknown";
    if (unknown && t.value !== undefined) {
      ctx.addIssue({ code: "custom", path: ["value"], message: "unknown values must not carry a value" });
    }
    if (!unknown && t.value === undefined) {
      ctx.addIssue({ code: "custom", path: ["value"], message: `a ${t.provenance.state} value is required` });
    }
  });
}

export type Tracked<T> = { value?: T; provenance: Provenance };

export function unknownValue(
  revision: number,
  source: z.infer<typeof sourceSchema> = { kind: "system" },
): Tracked<never> {
  return { provenance: { state: "unknown", source, evidence: [], revision } };
}

export function isResolved(t: Tracked<unknown>): boolean {
  return t.provenance.state === "specified" || t.provenance.state === "approved";
}
