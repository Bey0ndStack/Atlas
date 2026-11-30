import { architectureIrSchema, type ArchitectureIR, type Resource } from "../ir/architecture-ir";
import type { ResourceKind } from "../ir/catalog";
import { validateArchitecture } from "../ir/validate";

/**
 * Combining alternatives (ALT-04): take whole layers (network, compute, data) from a donor version into a base
 * version. Combination is only allowed when the result is structurally valid; incompatible combinations are
 * rejected with the reasons, never merged blindly.
 */
export const LAYERS = ["network", "compute", "data"] as const;
export type Layer = (typeof LAYERS)[number];

export const LAYER_OF: Record<ResourceKind, Layer> = {
  "aws.vpc": "network",
  "aws.subnet": "network",
  "aws.route_table": "network",
  "aws.internet_gateway": "network",
  "aws.nat_gateway": "network",
  "aws.security_group": "network",
  "aws.alb": "network",
  "aws.ecs_cluster": "compute",
  "aws.ecs_service": "compute",
  "aws.ecs_task_definition": "compute",
  "aws.iam_role": "compute",
  "aws.ecr_repository": "compute",
  "aws.autoscaling_group": "compute",
  "aws.eks_cluster": "compute",
  "aws.eks_node_group": "compute",
  "aws.rds_postgres": "data",
  "aws.s3_bucket": "data",
};

export const LAYER_LABELS: Record<Layer, string> = {
  network: "Network (VPC, subnets, gateways, load balancer, security groups)",
  compute: "Compute (containers, instances or Kubernetes, images, roles)",
  data: "Data (databases and object storage)",
};

export class CombineError extends Error {
  constructor(public readonly reasons: string[]) {
    super(`These alternatives cannot be combined: ${reasons.join(" ")}`);
  }
}

export type CombineInput = {
  base: ArchitectureIR;
  baseLabel: string;
  donor: ArchitectureIR;
  donorLabel: string;
  take: Layer[];
  version: number;
  userId: string;
  at: Date;
};

export function combineArchitectures(input: CombineInput): ArchitectureIR {
  const { base, donor } = input;
  const take = new Set(input.take);
  const reasons: string[] = [];
  if (!take.size) reasons.push("Choose at least one layer to take.");
  if (take.size === LAYERS.length)
    reasons.push("Taking every layer is not a combination; select that alternative instead.");
  if (base.requirementsRevision !== donor.requirementsRevision)
    reasons.push(
      `They were built from different requirements revisions (${base.requirementsRevision} and ${donor.requirementsRevision}).`,
    );
  if (base.provider.region.value !== donor.provider.region.value)
    reasons.push(
      `They target different regions (${base.provider.region.value ?? "unknown"} and ${donor.provider.region.value ?? "unknown"}).`,
    );
  if (reasons.length) throw new CombineError(reasons);

  const inTaken = (r: Resource) => take.has(LAYER_OF[r.kind]);
  const donorTaken = donor.resources.filter(inTaken);
  const kept = base.resources.filter((r) => !inTaken(r));
  const clash = donorTaken.filter((d) => kept.some((k) => k.id === d.id));
  if (clash.length) reasons.push(`Resource ids collide: ${clash.map((c) => c.id).join(", ")}.`);
  const resources = [...kept, ...structuredClone(donorTaken)];
  const ids = new Set(resources.map((r) => r.id));
  const takenIds = new Set(donorTaken.map((r) => r.id));
  const removedIds = new Set(base.resources.filter(inTaken).map((r) => r.id));

  // Parents of taken resources must exist in the result.
  for (const r of donorTaken)
    if (r.parentId && !ids.has(r.parentId))
      reasons.push(
        `${r.name} sits inside ${r.parentId}, which the ${input.baseLabel} network does not have.`,
      );

  const relationships = base.relationships.filter(
    (rel) => !removedIds.has(rel.from) && !removedIds.has(rel.to),
  );
  for (const rel of donor.relationships) {
    if (!takenIds.has(rel.from) && !takenIds.has(rel.to)) continue;
    if (!ids.has(rel.from) || !ids.has(rel.to)) {
      const missing = [rel.from, rel.to].filter((x) => !ids.has(x));
      reasons.push(
        `${rel.from} → ${rel.to} (${rel.type.replace(/_/g, " ")}) needs ${missing.join(", ")}, which the combination would not contain.`,
      );
      continue;
    }
    if (!relationships.some((x) => x.id === rel.id)) relationships.push(structuredClone(rel));
  }
  // Base resources that still point at something removed lose those links; report what disappears.
  for (const r of kept)
    if (r.parentId && removedIds.has(r.parentId) && !ids.has(r.parentId))
      reasons.push(`${r.name} sits inside ${r.parentId}, which would be removed.`);
  if (reasons.length) throw new CombineError([...new Set(reasons)]);

  const taken = [...take].sort((a, b) => LAYERS.indexOf(a) - LAYERS.indexOf(b));
  const ir: ArchitectureIR = {
    ...structuredClone(base),
    version: input.version,
    resources,
    relationships,
    assumptions: [
      ...base.assumptions,
      {
        id: `combined_${input.version}`,
        statement: `Combined: ${taken.join(", ")} from ${input.donorLabel}; everything else from ${input.baseLabel}.`,
        affects: [...takenIds].sort(),
        provenance: {
          state: "specified",
          source: { kind: "user", ref: input.userId },
          evidence: [],
          revision: input.version,
        },
      },
    ],
    decisions: base.decisions,
  };
  const parsed = architectureIrSchema.safeParse(ir);
  if (!parsed.success)
    throw new CombineError([`The result is not a valid architecture: ${parsed.error.issues[0]?.message}.`]);
  // Structural problems (dangling links, invalid placements or connection types) make a combination invalid.
  const structural = validateArchitecture(parsed.data).findings.filter((f) =>
    ["ARCH-000", "ARCH-001", "ARCH-002", "ARCH-003", "ARCH-004", "ARCH-005"].includes(f.ruleId),
  );
  if (structural.length) throw new CombineError(structural.map((f) => `${f.ruleId}: ${f.message}.`));
  return parsed.data;
}
