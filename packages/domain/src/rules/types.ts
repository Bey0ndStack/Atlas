import type { ArchitectureIR, Relationship, Resource } from "../ir/architecture-ir";
import type { ResourceKind } from "../ir/catalog";
import type { Finding } from "../ir/findings";
import { isResolved } from "../ir/provenance";
import type { RequirementsIR } from "../ir/requirements-ir";
import type { RawFinding } from "./structural";

export type Severity = Finding["severity"];
export type RuleCategory = Finding["category"];
export type Assessment = Finding["assessment"];

/** Requirement facts some rules depend on. Only values the user decided (specified/approved) count. */
export type RequirementFacts = {
  availability?: "best_effort" | "high" | "mission_critical";
  exposure?: "internet_facing" | "internal_only" | "mixed";
  classification?: "public" | "internal" | "confidential" | "regulated";
};

export function requirementFacts(ir: RequirementsIR | null | undefined): RequirementFacts {
  if (!ir) return {};
  const pick = <T>(t: { value?: unknown; provenance: { state: string } }) =>
    t && t.value !== undefined && isResolved(t as never) ? (t.value as T) : undefined;
  return {
    availability: pick(ir.availability.target),
    exposure: pick(ir.security.publicExposure),
    classification: pick(ir.data.classification),
  };
}

export type RuleContext = {
  ir: ArchitectureIR;
  /** Active (non-rejected) resources by id. */
  byId: Map<string, Resource>;
  /** Active relationships whose both ends exist. */
  rels: Relationship[];
  facts: RequirementFacts;
  structural: () => RawFinding[];
};

/** One finding produced by a rule; metadata (version, category, references) is added by the engine. */
export type RuleHit = {
  subject: string;
  resourceIds: string[];
  message: string;
  evidence: string;
  remediation?: string;
  severity?: Severity;
  blocking?: boolean;
  assessment?: Assessment;
  overridable?: boolean;
  requiresApproval?: boolean;
};

export type RuleReference = { title: string; url: string; publisher: "AWS" | "HashiCorp" | "Atlas" };

export type RuleDefinition = {
  id: string;
  name: string;
  /** Bump when the evaluation logic or evidence changes; overrides recorded against an older version go stale. */
  version: number;
  category: RuleCategory;
  description: string;
  /** Default severity; a hit may raise or lower it with evidence (e.g. confidential data). */
  severity: Severity;
  resourceKinds: ResourceKind[] | "all";
  /** What the finding's evidence must show. */
  requiredEvidence: string;
  remediation: string;
  blocking: boolean;
  /** Whether a blocking finding can be accepted with an explicit, reasoned human override. */
  overridable: boolean;
  references: RuleReference[];
  /** Structural rules cannot be disabled; policy rules can be disabled per organization. */
  canDisable: boolean;
  /** Query used to find supporting documentation in the knowledge base. */
  knowledgeQuery: string;
  evaluate: (ctx: RuleContext) => RuleHit[];
};

// ── helpers shared by rule implementations ───────────────────────────────────

export const val = (r: Resource | undefined, key: string): unknown => r?.properties[key]?.value;

export function related(
  ctx: RuleContext,
  from: string,
  type: Relationship["type"],
  kind?: ResourceKind,
): Resource[] {
  return ctx.rels
    .filter((x) => x.from === from && x.type === type)
    .map((x) => ctx.byId.get(x.to)!)
    .filter((r) => r && (!kind || r.kind === kind));
}

export function relatedTo(
  ctx: RuleContext,
  to: string,
  type: Relationship["type"],
  kind?: ResourceKind,
): Resource[] {
  return ctx.rels
    .filter((x) => x.to === to && x.type === type)
    .map((x) => ctx.byId.get(x.from)!)
    .filter((r) => r && (!kind || r.kind === kind));
}

export const ofKind = (ctx: RuleContext, ...kinds: ResourceKind[]) =>
  [...ctx.byId.values()].filter((r) => kinds.includes(r.kind));

export const subnetsOf = (ctx: RuleContext, id: string) => related(ctx, id, "uses", "aws.subnet");

export function zonesOf(subnets: Resource[]): { zones: string[]; unknown: string[] } {
  const zones = new Set<string>();
  const unknown: string[] = [];
  for (const s of subnets) {
    const z = val(s, "availability_zone");
    if (typeof z === "string") zones.add(z);
    else unknown.push(s.id);
  }
  return { zones: [...zones].sort(), unknown };
}

export const list = (v: unknown): string[] =>
  typeof v === "string"
    ? v
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean)
    : [];

export const describe = (r: Resource) => `"${r.name}" (${r.id})`;

/** Deterministic short hash (FNV-1a, 32-bit) used to tie an override to the evidence it accepted. */
export function evidenceHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
