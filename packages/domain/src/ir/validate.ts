import { getRule, RULES } from "../rules/registry";
import { structuralFindings, type RawFinding } from "../rules/structural";
import { evidenceHash, type RequirementFacts, type RuleContext } from "../rules/types";
import {
  architectureIrSchema,
  type ArchitectureIR,
  type Relationship,
  type Resource,
} from "./architecture-ir";
import { sortFindings, type Finding } from "./findings";

/**
 * Deterministic structural validator for Architecture IR (docs/ARCHITECTURE_IR.md §6).
 * Pure function: same input, same findings, same order. No AI involved.
 *
 * Rules:
 *   ARCH-000 schema violation              ARCH-005 cycle (parent chain or depends_on)
 *   ARCH-001 duplicate resource id         ARCH-006 required property unresolved
 *   ARCH-002 dangling relationship         ARCH-007 property not in catalog
 *   ARCH-003 relationship not allowed      ARCH-008 high-impact value awaiting approval
 *   ARCH-004 invalid placement (parent)    ARCH-009 property value has the wrong type
 *   ARCH-010 imported item awaiting review
 *   SEC-001  database reachable from the internet
 *
 * Since M5 every rule is defined in the rule registry (src/rules/registry.ts) with id, version, category,
 * severity, evidence, remediation, references and override policy; this module runs the registry.
 */
export type ValidationResult = {
  valid: boolean;
  /** True when no blocking finding exists, i.e. the IR may proceed to Terraform generation. */
  generatable: boolean;
  findings: Finding[];
  ir?: ArchitectureIR;
};

export type ValidateOptions = {
  /** Requirement facts (availability, exposure, classification) that requirement-aware rules use. */
  requirements?: RequirementFacts;
  /** Rule ids disabled by the organization (only rules with canDisable). */
  disabledRules?: readonly string[];
};

export function validateArchitecture(input: unknown, opts: ValidateOptions = {}): ValidationResult {
  const parsed = architectureIrSchema.safeParse(input);
  const schemaRule = getRule("ARCH-000")!;
  if (!parsed.success) {
    const findings = parsed.error.issues.slice(0, 50).map<Finding>((issue, i) => ({
      id: `ARCH-000:${issue.path.join(".") || "root"}:${i}`,
      ruleId: "ARCH-000",
      ruleVersion: schemaRule.version,
      category: "structure",
      assessment: "violation",
      severity: "critical",
      resourceIds: [],
      message: `Architecture IR does not match schema ${"atlas.architecture/v0"}`,
      evidence: `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      remediation: "Fix the document so it matches the published Architecture IR schema.",
      blocking: true,
      requiresApproval: false,
      overridable: false,
      override: null,
      references: schemaRule.references,
    }));
    return { valid: false, generatable: false, findings };
  }
  const ir = parsed.data;
  const byId = new Map<string, Resource>();
  for (const r of ir.resources) if (r.provenance.state !== "rejected" && !byId.has(r.id)) byId.set(r.id, r);
  const rels: Relationship[] = ir.relationships.filter(
    (x) => x.provenance.state !== "rejected" && byId.has(x.from) && byId.has(x.to),
  );
  let cache: RawFinding[] | undefined;
  const ctx: RuleContext = {
    ir,
    byId,
    rels,
    facts: opts.requirements ?? {},
    structural: () => (cache ??= structuralFindings(ir)),
  };
  const disabled = new Set(opts.disabledRules ?? []);
  const findings: Finding[] = [];
  for (const rule of RULES) {
    if (rule.id === "ARCH-000" || (rule.canDisable && disabled.has(rule.id))) continue;
    for (const hit of rule.evaluate(ctx)) {
      const blocking = hit.blocking ?? rule.blocking;
      const overridable = blocking && (hit.overridable ?? rule.overridable);
      findings.push({
        id: `${rule.id}:${hit.subject}`,
        ruleId: rule.id,
        ruleVersion: rule.version,
        category: rule.category,
        assessment: hit.assessment ?? "violation",
        severity: hit.severity ?? rule.severity,
        resourceIds: hit.resourceIds,
        message: hit.message,
        evidence: hit.evidence,
        remediation: hit.remediation ?? rule.remediation,
        blocking,
        requiresApproval: hit.requiresApproval ?? overridable,
        overridable,
        override: null,
        references: rule.references,
      });
    }
  }
  // Explicit overrides (with a reason) accept a blocking finding only while the rule version and evidence are
  // unchanged; a changed finding needs a new decision.
  for (const f of findings) {
    const o = ir.overrides.find((x) => x.findingId === f.id);
    if (!o || !f.overridable) continue;
    const current = o.ruleVersion === f.ruleVersion && o.evidenceHash === evidenceHash(f.evidence);
    f.override = { state: current ? "active" : "stale", reason: o.reason, by: o.by, at: o.at };
    if (current) f.blocking = false;
  }
  const sorted = sortFindings(findings);
  return { valid: true, generatable: !sorted.some((f) => f.blocking), findings: sorted, ir };
}
