import { z } from "zod";

export const findingSchema = z.object({
  /** Deterministic: `${ruleId}:${subject}` so the same problem keeps the same id across runs. */
  id: z.string(),
  ruleId: z.string().regex(/^[A-Z]+-\d{3}$/),
  severity: z.enum(["critical", "high", "medium", "low", "info"]),
  resourceIds: z.array(z.string()),
  message: z.string(),
  evidence: z.string(),
  remediation: z.string(),
  /** Blocks Terraform generation until resolved. */
  blocking: z.boolean(),
  /** Can be resolved by an explicit user approval instead of a change. */
  requiresApproval: z.boolean(),
  /** Rule metadata copied onto each finding so a stored finding stays explainable (M5 rule registry). */
  ruleVersion: z.number().int().positive().default(1),
  category: z.enum(["structure", "provenance", "security", "network", "availability"]).default("structure"),
  /** violation: the model breaks the rule · recommendation: allowed but advised against · insufficient_information: cannot be decided yet. */
  assessment: z.enum(["violation", "recommendation", "insufficient_information"]).default("violation"),
  /** A blocking finding with overridable = true can be accepted with an explicit, reasoned override. */
  overridable: z.boolean().default(false),
  override: z
    .object({
      state: z.enum(["active", "stale"]),
      reason: z.string(),
      by: z.string(),
      at: z.string(),
    })
    .nullable()
    .default(null),
  references: z.array(z.object({ title: z.string(), url: z.string(), publisher: z.string() })).default([]),
});
export type Finding = z.infer<typeof findingSchema>;

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.id.localeCompare(b.id),
  );
}

/** The parts of a finding that decide whether a stored copy still matches today's validation. */
export type FindingSignatureInput = { id: string; ruleVersion?: number; blocking: boolean };

const signature = (f: FindingSignatureInput) => `${f.id}@${f.ruleVersion ?? 1}:${f.blocking}`;

/**
 * Compares the findings stored with an architecture version against the findings validation produces today.
 * They drift when a rule was added, removed, disabled or re-enabled for the organization, when a rule's version
 * changed, when requirements changed what a rule decides, or when a finding's blocking state changed (for example
 * an override that became stale). Order does not matter. Pure: the UI flags drift, it never rewrites stored data.
 */
export function compareStoredFindings(
  stored: readonly FindingSignatureInput[],
  current: readonly FindingSignatureInput[],
): { stale: boolean; added: string[]; removed: string[] } {
  const was = new Set(stored.map(signature));
  const now = new Set(current.map(signature));
  const added = [...now].filter((s) => !was.has(s)).sort();
  const removed = [...was].filter((s) => !now.has(s)).sort();
  return { stale: added.length > 0 || removed.length > 0, added, removed };
}
