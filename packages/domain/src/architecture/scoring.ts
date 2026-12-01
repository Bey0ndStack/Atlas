import { z } from "zod";
import type { RequirementsIR } from "../ir/requirements-ir";
import { getTracked } from "../requirements/engine";
import { sizeTier, type PatternId } from "./patterns";

/**
 * Explainable, rule-based scoring (ALT-03). Every number links to the rules and inputs that produced it; no
 * model is involved. Scores are 1–5 where higher is better for the user (for operational complexity, higher
 * means simpler to run).
 */
export const DIMENSIONS = [
  "cost",
  "security",
  "availability",
  "reliability",
  "scalability",
  "operational_simplicity",
  "maintainability",
  "performance",
  "flexibility",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export const DIMENSION_LABELS: Record<Dimension, string> = {
  cost: "Cost",
  security: "Security",
  availability: "Availability",
  reliability: "Reliability",
  scalability: "Scalability",
  operational_simplicity: "Operational simplicity",
  maintainability: "Maintainability",
  performance: "Performance",
  flexibility: "Flexibility",
};

export const prioritiesSchema = z.partialRecord(z.enum(DIMENSIONS), z.number().int().min(0).max(5));
export type Priorities = Partial<Record<Dimension, number>>;

const BASE: Record<PatternId, Record<Dimension, number>> = {
  ecs_fargate: {
    cost: 3,
    security: 4,
    availability: 4,
    reliability: 4,
    scalability: 4,
    operational_simplicity: 5,
    maintainability: 4,
    performance: 3,
    flexibility: 3,
  },
  ec2_autoscaling: {
    cost: 4,
    security: 3,
    availability: 4,
    reliability: 3,
    scalability: 3,
    operational_simplicity: 3,
    maintainability: 3,
    performance: 4,
    flexibility: 4,
  },
  eks: {
    cost: 2,
    security: 4,
    availability: 4,
    reliability: 4,
    scalability: 5,
    operational_simplicity: 1,
    maintainability: 3,
    performance: 4,
    flexibility: 5,
  },
};

export type ScoreReason = { rule: string; text: string; delta: number };
export type DimensionScore = { dimension: Dimension; score: number; base: number; reasons: ScoreReason[] };
export type AlternativeScore = {
  pattern: PatternId;
  dimensions: DimensionScore[];
  weights: Record<Dimension, number>;
  total: number;
  inputs: Record<string, unknown>;
  flags: string[];
};

const val = (ir: RequirementsIR, path: string) => {
  const t = getTracked(ir, path);
  return t && t.provenance.state !== "unknown" && t.provenance.state !== "rejected" ? t.value : undefined;
};

/** Default weights: equal, adjusted by the user's stated cost priority; explicit priorities override. */
export function defaultWeights(ir: RequirementsIR, priorities: Priorities = {}): Record<Dimension, number> {
  const w = Object.fromEntries(DIMENSIONS.map((d) => [d, 1])) as Record<Dimension, number>;
  const budget = val(ir, "budget.priority");
  if (budget === "minimize_cost") w.cost = 3;
  if (budget === "maximize_resilience") {
    w.availability = 3;
    w.reliability = 3;
  }
  if (val(ir, "data.classification") === "regulated" || val(ir, "data.classification") === "confidential")
    w.security = 2;
  return { ...w, ...priorities };
}

export function scorePattern(
  pattern: PatternId,
  ir: RequirementsIR,
  priorities: Priorities = {},
): AlternativeScore {
  const maturity = val(ir, "preferences.teamOpsMaturity") as string | undefined;
  const users = val(ir, "traffic.expectedUsers") as number | undefined;
  const availability = val(ir, "availability.target") as string | undefined;
  const tier = sizeTier(users);
  const flags: string[] = [];

  const dimensions = DIMENSIONS.map<DimensionScore>((d) => {
    const base = BASE[pattern][d];
    const reasons: ScoreReason[] = [
      {
        rule: `BASE-${pattern}`,
        text: `Pattern baseline for ${DIMENSION_LABELS[d].toLowerCase()}`,
        delta: 0,
      },
    ];
    const adj = (rule: string, text: string, delta: number) => reasons.push({ rule, text, delta });

    if (pattern === "eks" && d === "operational_simplicity" && maturity === "high")
      adj("R-OPS-1", "Team operational maturity is high: Kubernetes overhead is manageable", +2);
    if (pattern !== "ecs_fargate" && d === "maintainability" && maturity === "low")
      adj(
        "R-OPS-2",
        "Team operational maturity is low: self-managed hosts/clusters are harder to maintain",
        -1,
      );
    if (pattern === "eks" && d === "maintainability" && maturity === "high")
      adj("R-OPS-3", "Team operational maturity is high", +1);
    if (pattern === "eks" && d === "cost" && tier === 0)
      adj("R-COST-1", "Small workload (≤10k users): the fixed EKS control-plane cost weighs more", -1);
    if (pattern === "ec2_autoscaling" && d === "cost" && tier === 2)
      adj("R-COST-2", "Large steady workload: EC2 savings plans apply", +1);
    if (pattern === "ecs_fargate" && d === "cost" && tier === 2)
      adj("R-COST-3", "Large steady workload: Fargate's per-vCPU premium grows", -1);
    if ((d === "availability" || d === "reliability") && availability === "best_effort")
      adj("R-AV-1", "Best-effort availability: single NAT gateway and single-AZ database", -1);
    if (pattern === "eks" && d === "scalability" && tier < 2)
      adj("R-SCALE-1", "Scale needs do not require Kubernetes-level scheduling", -1);

    const score = Math.max(1, Math.min(5, base + reasons.reduce((a, r) => a + r.delta, 0)));
    return { dimension: d, score, base, reasons };
  });

  const weights = defaultWeights(ir, priorities);
  const wsum = DIMENSIONS.reduce((a, d) => a + weights[d], 0) || 1;
  let total = dimensions.reduce((a, s) => a + s.score * weights[s.dimension], 0) / wsum;
  if (pattern === "eks" && maturity !== "high") {
    // R-K8S-1: never recommend Kubernetes by default (PRD Module B); it stays available for comparison.
    total = Math.min(total, 2.5);
    flags.push(
      "R-K8S-1: Kubernetes is shown for comparison only; it is not recommended unless the team's operational maturity is high.",
    );
  }
  return {
    pattern,
    dimensions,
    weights,
    total: Math.round(total * 100) / 100,
    inputs: { maturity, users, availability, tier },
    flags,
  };
}

/** Ranks patterns by total; ties break by operational simplicity, then by pattern order (deterministic). */
export function rankPatterns(
  patterns: PatternId[],
  ir: RequirementsIR,
  priorities: Priorities = {},
): AlternativeScore[] {
  const scores = patterns.map((p) => scorePattern(p, ir, priorities));
  const simple = (s: AlternativeScore) =>
    s.dimensions.find((d) => d.dimension === "operational_simplicity")!.score;
  return scores.sort(
    (a, b) =>
      b.total - a.total || simple(b) - simple(a) || patterns.indexOf(a.pattern) - patterns.indexOf(b.pattern),
  );
}
