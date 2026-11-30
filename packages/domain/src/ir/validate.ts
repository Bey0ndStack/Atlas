import { architectureIrSchema, type ArchitectureIR, type Resource } from "./architecture-ir";
import { CATALOG, relationshipAllowed } from "./catalog";
import { sortFindings, type Finding } from "./findings";
import { isResolved } from "./provenance";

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
 */
export type ValidationResult = {
  valid: boolean;
  /** True when no blocking finding exists, i.e. the IR may proceed to Terraform generation. */
  generatable: boolean;
  findings: Finding[];
  ir?: ArchitectureIR;
};

export function validateArchitecture(input: unknown): ValidationResult {
  const parsed = architectureIrSchema.safeParse(input);
  if (!parsed.success) {
    const findings = parsed.error.issues.slice(0, 50).map<Finding>((issue, i) => ({
      id: `ARCH-000:${issue.path.join(".") || "root"}:${i}`,
      ruleId: "ARCH-000",
      severity: "critical",
      resourceIds: [],
      message: `Architecture IR does not match schema ${"atlas.architecture/v0"}`,
      evidence: `${issue.path.join(".") || "(root)"}: ${issue.message}`,
      remediation: "Fix the document so it matches the published Architecture IR schema.",
      blocking: true,
      requiresApproval: false,
    }));
    return { valid: false, generatable: false, findings };
  }

  const ir = parsed.data;
  const findings: Finding[] = [];
  const push = (f: Omit<Finding, "id"> & { subject: string }) => {
    const { subject, ...rest } = f;
    findings.push({ id: `${f.ruleId}:${subject}`, ...rest });
  };

  // Rejected resources are kept for history but are not part of the design.
  const active = ir.resources.filter((r) => r.provenance.state !== "rejected");
  const byId = new Map<string, Resource>();
  for (const r of active) {
    if (byId.has(r.id)) {
      push({
        ruleId: "ARCH-001",
        subject: r.id,
        severity: "critical",
        resourceIds: [r.id],
        message: `Duplicate resource id "${r.id}"`,
        evidence: `More than one resource uses id "${r.id}".`,
        remediation: "Give every resource a unique id; ids become Terraform resource names.",
        blocking: true,
        requiresApproval: false,
      });
    } else byId.set(r.id, r);
  }

  // Placement (containment) rules.
  for (const r of byId.values()) {
    const spec = CATALOG[r.kind];
    if (!r.parentId) {
      if (spec.parentRequired) {
        push({
          ruleId: "ARCH-004",
          subject: r.id,
          severity: "high",
          resourceIds: [r.id],
          message: `${spec.label} "${r.name}" must be placed inside a ${spec.parents.map((p) => CATALOG[p].label).join(" or ")}`,
          evidence: `${r.id} has no parentId.`,
          remediation: `Place it inside a ${spec.parents.map((p) => CATALOG[p].label).join(" or ")}.`,
          blocking: true,
          requiresApproval: false,
        });
      }
      continue;
    }
    const parent = byId.get(r.parentId);
    if (!parent || !spec.parents.includes(parent.kind)) {
      push({
        ruleId: "ARCH-004",
        subject: r.id,
        severity: "high",
        resourceIds: [r.id, r.parentId],
        message: parent
          ? `${spec.label} cannot be placed inside a ${CATALOG[parent.kind].label}`
          : `${spec.label} "${r.name}" is placed inside a resource that does not exist`,
        evidence: `${r.id}.parentId = "${r.parentId}"${parent ? ` (${parent.kind})` : ""}.`,
        remediation: spec.parents.length
          ? `Allowed parents: ${spec.parents.map((p) => CATALOG[p].label).join(", ")}.`
          : `${spec.label} is a top-level resource; remove parentId.`,
        blocking: true,
        requiresApproval: false,
      });
    }
  }

  // Cycles in containment chains.
  for (const r of byId.values()) {
    const seen = new Set<string>([r.id]);
    let cur = r.parentId ? byId.get(r.parentId) : undefined;
    while (cur) {
      if (seen.has(cur.id)) {
        if (cur.id === r.id) {
          push({
            ruleId: "ARCH-005",
            subject: `parent:${r.id}`,
            severity: "critical",
            resourceIds: [...seen].sort(),
            message: "Circular placement",
            evidence: `Following parentId from ${r.id} returns to ${r.id}.`,
            remediation: "Containment must form a tree.",
            blocking: true,
            requiresApproval: false,
          });
        }
        break;
      }
      seen.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }

  // Relationships.
  const activeRels = ir.relationships.filter((rel) => rel.provenance.state !== "rejected");
  const dependsOn = new Map<string, string[]>();
  for (const rel of activeRels) {
    const from = byId.get(rel.from);
    const to = byId.get(rel.to);
    if (!from || !to) {
      push({
        ruleId: "ARCH-002",
        subject: rel.id,
        severity: "critical",
        resourceIds: [rel.from, rel.to],
        message: `Relationship "${rel.id}" points to a resource that does not exist`,
        evidence: `${rel.type}: ${rel.from} → ${rel.to}; missing ${[!from && rel.from, !to && rel.to].filter(Boolean).join(", ")}.`,
        remediation: "Remove the relationship or add the missing resource.",
        blocking: true,
        requiresApproval: false,
      });
      continue;
    }
    if (rel.from === rel.to) {
      push({
        ruleId: "ARCH-003",
        subject: rel.id,
        severity: "high",
        resourceIds: [rel.from],
        message: "A resource cannot have a relationship with itself",
        evidence: `${rel.type}: ${rel.from} → ${rel.to}.`,
        remediation: "Remove the relationship.",
        blocking: true,
        requiresApproval: false,
      });
      continue;
    }
    if (!relationshipAllowed(rel.type, from.kind, to.kind)) {
      push({
        ruleId: "ARCH-003",
        subject: rel.id,
        severity: "high",
        resourceIds: [from.id, to.id],
        message: `"${rel.type}" is not a valid relationship from ${CATALOG[from.kind].label} to ${CATALOG[to.kind].label}`,
        evidence: `${rel.id}: ${from.kind} -[${rel.type}]-> ${to.kind}.`,
        remediation: "Use a supported relationship type, or connect different resources.",
        blocking: true,
        requiresApproval: false,
      });
    }
    if (rel.type === "depends_on") dependsOn.set(rel.from, [...(dependsOn.get(rel.from) ?? []), rel.to]);
  }
  for (const cycle of findCycles(dependsOn)) {
    push({
      ruleId: "ARCH-005",
      subject: `depends_on:${cycle.join(">")}`,
      severity: "critical",
      resourceIds: [...cycle].sort(),
      message: "Circular dependency",
      evidence: `depends_on cycle: ${[...cycle, cycle[0]].join(" → ")}.`,
      remediation:
        "Remove one of the depends_on relationships; Terraform cannot apply circular dependencies.",
      blocking: true,
      requiresApproval: false,
    });
  }

  // Properties against the catalog.
  for (const r of byId.values()) {
    const spec = CATALOG[r.kind];
    for (const [key, value] of Object.entries(r.properties)) {
      const p = spec.properties[key];
      if (!p) {
        push({
          ruleId: "ARCH-007",
          subject: `${r.id}.${key}`,
          severity: "high",
          resourceIds: [r.id],
          message: `"${key}" is not a supported property of ${spec.label}`,
          evidence: `${r.id}.${key} is not in the Atlas resource catalog.`,
          remediation: "Remove it. Atlas never passes unsupported properties to Terraform.",
          blocking: true,
          requiresApproval: false,
        });
        continue;
      }
      if (value.value !== undefined && !typeMatches(p, value.value)) {
        push({
          ruleId: "ARCH-009",
          subject: `${r.id}.${key}`,
          severity: "high",
          resourceIds: [r.id],
          message: `${spec.label} "${r.name}": ${key} has an invalid value`,
          evidence: `Expected ${p.type}${p.values ? ` (${p.values.join(" | ")})` : ""}, got ${JSON.stringify(value.value)}.`,
          remediation: "Provide a value of the expected type.",
          blocking: true,
          requiresApproval: false,
        });
        continue;
      }
      const state = value.provenance.state;
      if (p.highImpact && (state === "proposed" || state === "inferred")) {
        push({
          ruleId: "ARCH-008",
          subject: `${r.id}.${key}`,
          severity: "medium",
          resourceIds: [r.id],
          message: `${spec.label} "${r.name}": ${key} = ${JSON.stringify(value.value)} was ${state}, not decided by you`,
          evidence: value.provenance.rationale ?? `${state} by ${value.provenance.source.kind}.`,
          remediation: "Approve or change this value. It affects security, cost or availability.",
          blocking: true,
          requiresApproval: true,
        });
      }
    }
    for (const [key, p] of Object.entries(spec.properties)) {
      if (!p.required) continue;
      const v = r.properties[key];
      const usable =
        v &&
        v.value !== undefined &&
        (isResolved(v) || v.provenance.state === "proposed" || v.provenance.state === "inferred");
      if (!usable) {
        push({
          ruleId: "ARCH-006",
          subject: `${r.id}.${key}`,
          severity: "medium",
          resourceIds: [r.id],
          message: `${spec.label} "${r.name}": ${key} is ${v ? v.provenance.state : "missing"}`,
          evidence: `${p.description}. Required before Terraform generation.`,
          remediation: `Specify ${key}. Atlas will not fill it with a default.`,
          blocking: true,
          requiresApproval: false,
        });
      }
    }
  }

  // Items mapped from an imported diagram stay unreviewed until the user approves or resolves them.
  const reviewable = (state: string, kind: string) =>
    kind === "document" && (state === "inferred" || state === "proposed");
  for (const r of byId.values()) {
    if (reviewable(r.provenance.state, r.provenance.source.kind))
      push({
        ruleId: "ARCH-010",
        subject: r.id,
        severity: "medium",
        resourceIds: [r.id],
        message: `${CATALOG[r.kind].label} "${r.name}" was mapped from an imported diagram`,
        evidence: r.provenance.rationale ?? `Imported from ${r.provenance.source.ref ?? "a diagram"}.`,
        remediation: "Check the mapping, then approve it (or change or remove the resource).",
        blocking: true,
        requiresApproval: true,
      });
  }
  for (const rel of activeRels) {
    if (reviewable(rel.provenance.state, rel.provenance.source.kind))
      push({
        ruleId: "ARCH-010",
        subject: rel.id,
        severity: "medium",
        resourceIds: [rel.from, rel.to],
        message: `Connection ${rel.from} → ${rel.to} (${rel.type.replace(/_/g, " ")}) was mapped from an imported diagram`,
        evidence: rel.provenance.rationale ?? "Imported connector.",
        remediation: "Approve the connection or remove it.",
        blocking: true,
        requiresApproval: true,
      });
  }
  for (const a of ir.assumptions) {
    if (reviewable(a.provenance.state, a.provenance.source.kind))
      push({
        ruleId: "ARCH-010",
        subject: a.id,
        severity: "medium",
        resourceIds: a.affects,
        message: `Import note needs review: ${a.statement}`,
        evidence: a.provenance.rationale ?? "Unmapped item in the imported diagram.",
        remediation: "Acknowledge the note (it stays in the architecture) or remove it.",
        blocking: true,
        requiresApproval: true,
      });
  }

  // Initial security rule: databases must not be reachable from the internet.
  for (const r of byId.values()) {
    if (r.kind !== "aws.rds_postgres") continue;
    const reasons: string[] = [];
    if (r.properties.publicly_accessible?.value === true) reasons.push("publicly_accessible = true");
    const subnets = activeRels
      .filter((rel) => rel.type === "uses" && rel.from === r.id)
      .map((rel) => byId.get(rel.to))
      .filter((s): s is Resource => s?.kind === "aws.subnet");
    const publicSubnets = subnets.filter((s) => s.properties.tier?.value === "public");
    if (publicSubnets.length)
      reasons.push(`placed in public subnet(s): ${publicSubnets.map((s) => s.id).join(", ")}`);
    if (reasons.length) {
      const approved = r.properties.publicly_accessible?.provenance.state === "approved";
      push({
        ruleId: "SEC-001",
        subject: r.id,
        severity: "high",
        resourceIds: [r.id, ...publicSubnets.map((s) => s.id)],
        message: `Database "${r.name}" is reachable from the internet`,
        evidence: reasons.join("; ") + ".",
        remediation:
          "Set publicly_accessible = false and place the database in private subnets. Reach it through your application tier.",
        blocking: !approved,
        requiresApproval: true,
      });
    }
  }

  const sorted = sortFindings(findings);
  return { valid: true, generatable: !sorted.some((f) => f.blocking), findings: sorted, ir };
}

function typeMatches(
  p: (typeof CATALOG)[keyof typeof CATALOG]["properties"][string],
  v: string | number | boolean,
) {
  if (p.type === "enum") return typeof v === "string" && (p.values ?? []).includes(v);
  return typeof v === p.type;
}

/** Returns each elementary cycle once, rotated to start at its smallest id (deterministic). */
function findCycles(graph: Map<string, string[]>): string[][] {
  const cycles = new Map<string, string[]>();
  const nodes = [...graph.keys()].sort();
  for (const start of nodes) {
    const stack: { node: string; path: string[] }[] = [{ node: start, path: [start] }];
    while (stack.length) {
      const { node, path } = stack.pop()!;
      for (const next of [...(graph.get(node) ?? [])].sort()) {
        if (next === start) {
          const min = path.reduce((a, b) => (a < b ? a : b));
          const i = path.indexOf(min);
          const rotated = [...path.slice(i), ...path.slice(0, i)];
          cycles.set(rotated.join(">"), rotated);
        } else if (!path.includes(next) && next > start) {
          stack.push({ node: next, path: [...path, next] });
        }
      }
    }
  }
  return [...cycles.values()];
}
