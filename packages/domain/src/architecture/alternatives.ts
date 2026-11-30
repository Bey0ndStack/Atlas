import { requirementFacts } from "../rules/types";
import { costProfile, type CostProfile } from "./cost";
import { z } from "zod";
import type { ArchitectureIR } from "../ir/architecture-ir";
import { CATALOG } from "../ir/catalog";
import type { Finding } from "../ir/findings";
import { findMissingRequirements, type RequirementsIR } from "../ir/requirements-ir";
import { validateArchitecture } from "../ir/validate";
import { getTracked } from "../requirements/engine";
import { buildPattern, PATTERN_IDS, PATTERNS, type PatternId } from "./patterns";
import { rankPatterns, type AlternativeScore, type Priorities } from "./scoring";

/** Which patterns fit the stated compute preference (explicit, testable eligibility rules). */
export function eligiblePatterns(ir: RequirementsIR): { patterns: PatternId[]; notes: string[] } {
  const t = getTracked(ir, "preferences.compute");
  const compute = t && t.provenance.state !== "rejected" ? (t.value as string | undefined) : undefined;
  const rejectedCompute = t?.provenance.state === "rejected" ? (t.value as string) : undefined;
  const notes: string[] = [];
  let patterns: PatternId[] = [...PATTERN_IDS];
  if (compute === "virtual_machines") patterns = ["ec2_autoscaling", "ecs_fargate"];
  if (compute === "serverless") {
    patterns = ["ecs_fargate", "ec2_autoscaling"];
    notes.push(
      "A function-based (Lambda) pattern is not in the V1 catalog yet; Fargate is the closest serverless-container option.",
    );
  }
  // Kubernetes is only proposed when the team says it can run it (R-K8S-1). Otherwise it is explained, not offered.
  const maturity = getTracked(ir, "preferences.teamOpsMaturity");
  if (
    !(maturity && maturity.provenance.state !== "rejected" && maturity.value === "high") &&
    patterns.includes("eks")
  ) {
    patterns = patterns.filter((p) => p !== "eks");
    notes.push(
      "Kubernetes (EKS) is not proposed: nothing in the requirements justifies its operational overhead. Set team operations maturity to high to include it.",
    );
  }
  if (rejectedCompute === "containers")
    notes.push(
      "You rejected containers; the remaining patterns still run containers because no non-container pattern exists yet.",
    );
  return { patterns, notes };
}

export type AlternativeSummary = {
  pattern: PatternId;
  name: string;
  overview: string;
  components: { kind: string; label: string; count: number }[];
  pros: string[];
  cons: string[];
  security: string[];
  operations: string[];
  /** Rough, IR-derived cost drivers. Not a price estimate (see costProfile). */
  costAssumptions: string[];
  cost?: CostProfile;
  openQuestions: string[];
  confidence: number;
  narrativeSource: "rules" | "ai";
};

export type GeneratedAlternative = {
  pattern: PatternId;
  rank: number;
  ir: ArchitectureIR;
  score: AlternativeScore;
  findings: Finding[];
  summary: AlternativeSummary;
};

export class AlternativesBlockedError extends Error {
  constructor(public readonly missing: string[]) {
    super(`Resolve the critical requirements first: ${missing.join(", ")}`);
  }
}

function summarize(
  pattern: PatternId,
  ir: ArchitectureIR,
  findings: Finding[],
  notes: string[],
): AlternativeSummary {
  const cost = costProfile(ir);
  const info = PATTERNS[pattern];
  const counts = new Map<string, number>();
  for (const r of ir.resources) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
  const missing = findings.filter((f) => f.ruleId === "ARCH-006");
  const approvals = findings.filter((f) => f.ruleId === "ARCH-008").length;
  const openQuestions = [
    ...missing.map((f) => f.message),
    ...(approvals
      ? [`${approvals} proposed security, cost or availability settings need your approval.`]
      : []),
    ...info.notes,
    ...notes,
  ];
  return {
    pattern,
    name: info.name,
    overview: info.summary,
    components: [...counts].map(([kind, count]) => ({
      kind,
      label: CATALOG[kind as keyof typeof CATALOG].label,
      count,
    })),
    pros: info.pros,
    cons: info.cons,
    security: info.security,
    operations: info.operations,
    costAssumptions: cost.drivers,
    cost,
    openQuestions,
    confidence: Math.max(0.3, Math.round((0.85 - 0.05 * missing.length) * 100) / 100),
    narrativeSource: "rules",
  };
}

/**
 * Generates 2–3 alternatives from a requirements revision (ALT-01). Deterministic: same requirements +
 * priorities → same alternatives, scores and order. AI agents only add narrative on top (never IR values).
 */
export function generateAlternatives(input: {
  requirements: RequirementsIR;
  requirementsRevision: number;
  projectId: string;
  firstVersion: number;
  priorities?: Priorities;
  max?: number;
}): GeneratedAlternative[] {
  const missing = findMissingRequirements(input.requirements);
  if (missing.length) throw new AlternativesBlockedError(missing.map((m) => m.path));
  const { patterns, notes } = eligiblePatterns(input.requirements);
  const ranked = rankPatterns(patterns, input.requirements, input.priorities).slice(0, input.max ?? 3);
  return ranked.map((score, i) => {
    const ir = buildPattern(score.pattern, {
      requirements: input.requirements,
      requirementsRevision: input.requirementsRevision,
      projectId: input.projectId,
      version: input.firstVersion + i,
    });
    const findings = validateArchitecture(ir, {
      requirements: requirementFacts(input.requirements),
    }).findings;
    return {
      pattern: score.pattern,
      rank: i + 1,
      ir,
      score,
      findings,
      summary: summarize(score.pattern, ir, findings, notes),
    };
  });
}

/** Contract for the Architecture Design Agent: narrative only, keyed by pattern; never IR values. */
export const architectNarrativeSchema = z.object({
  alternatives: z
    .array(
      z.object({
        pattern: z.enum(PATTERN_IDS),
        overview: z.string().min(10).max(800),
        pros: z.array(z.string().min(3).max(200)).min(1).max(6),
        cons: z.array(z.string().min(3).max(200)).min(1).max(6),
        openQuestions: z.array(z.string().min(3).max(300)).max(6),
        confidence: z.number().min(0).max(1),
      }),
    )
    .min(1)
    .max(3),
  recommendation: z.object({ pattern: z.enum(PATTERN_IDS), reason: z.string().min(10).max(600) }),
});
export type ArchitectNarrative = z.infer<typeof architectNarrativeSchema>;

/** Contract for the Architecture Review Agent (independent provider): concerns per alternative. */
export const reviewSchema = z.object({
  reviews: z
    .array(
      z.object({
        pattern: z.enum(PATTERN_IDS),
        concerns: z
          .array(z.object({ severity: z.enum(["high", "medium", "low"]), text: z.string().min(5).max(400) }))
          .max(8),
        agreesWithRecommendation: z.boolean(),
      }),
    )
    .max(3),
});
export type ArchitectureReview = z.infer<typeof reviewSchema>;

/** Merges an AI narrative into rule-based summaries without touching IR, scores or findings. */
export function applyNarrative(
  alts: GeneratedAlternative[],
  narrative: ArchitectNarrative,
): GeneratedAlternative[] {
  return alts.map((a) => {
    const n = narrative.alternatives.find((x) => x.pattern === a.pattern);
    if (!n) return a;
    return {
      ...a,
      summary: {
        ...a.summary,
        overview: n.overview,
        pros: n.pros,
        cons: n.cons,
        openQuestions: [
          ...a.summary.openQuestions,
          ...n.openQuestions.filter((q) => !a.summary.openQuestions.includes(q)),
        ],
        confidence: Math.min(a.summary.confidence, n.confidence),
        narrativeSource: "ai",
      },
    };
  });
}
