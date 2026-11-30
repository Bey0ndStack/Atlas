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
});
export type Finding = z.infer<typeof findingSchema>;

const SEVERITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3, info: 4 } as const;

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.id.localeCompare(b.id),
  );
}
