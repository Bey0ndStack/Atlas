import { z } from "zod";
import { architectureIrSchema, type ArchitectureIR, type Resource } from "../ir/architecture-ir";
import { validateArchitecture, type ValidateOptions } from "../ir/validate";
import { evidenceHash } from "../rules/types";
import { CATALOG, RELATIONSHIP_TYPES, RESOURCE_KINDS, relationshipAllowed } from "../ir/catalog";
import type { Provenance } from "../ir/provenance";

/**
 * Typed architecture edits (VIS-02/03/04). Every persisted batch produces a new architecture version. The
 * same operations back the API, the resource inspector and the visual designer, so a canvas edit and an API
 * edit are validated identically.
 */
const id = z.string().regex(/^[a-z][a-z0-9_]{0,62}$/);
const scalar = z.union([z.string().max(500), z.number(), z.boolean()]);

export const architectureEditSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set_property"), resourceId: id, key: z.string().min(1).max(64), value: scalar }),
  z.object({ op: z.literal("clear_property"), resourceId: id, key: z.string().min(1).max(64) }),
  z.object({ op: z.literal("approve_property"), resourceId: id, key: z.string().min(1).max(64) }),
  z.object({ op: z.literal("approve_all_proposed") }),
  z.object({
    op: z.literal("add_resource"),
    resource: z.object({
      id,
      kind: z.enum(RESOURCE_KINDS),
      name: z.string().min(1).max(120),
      parentId: id.optional(),
      layout: z.object({ x: z.number(), y: z.number() }).optional(),
    }),
  }),
  z.object({ op: z.literal("remove_resource"), resourceId: id }),
  z.object({ op: z.literal("rename_resource"), resourceId: id, name: z.string().min(1).max(120) }),
  z.object({ op: z.literal("set_parent"), resourceId: id, parentId: id.nullable() }),
  z.object({ op: z.literal("move"), resourceId: id, x: z.number(), y: z.number() }),
  z.object({
    op: z.literal("add_relationship"),
    type: z.enum(RELATIONSHIP_TYPES),
    from: id,
    to: id,
    port: z.number().int().min(1).max(65535).optional(),
  }),
  z.object({ op: z.literal("remove_relationship"), relationshipId: z.string().min(1).max(100) }),
  z.object({
    op: z.literal("approve_item"),
    target: z.enum(["resource", "relationship"]),
    id: z.string().min(1).max(130),
  }),
  z.object({
    op: z.literal("resolve_annotation"),
    annotationId: z.string().min(1).max(80),
    resolution: z.enum(["acknowledge", "remove"]),
  }),
  z.object({
    op: z.literal("override_finding"),
    findingId: z.string().min(1).max(200),
    reason: z.string().trim().min(10, "Explain the override in at least 10 characters").max(2000),
  }),
  z.object({ op: z.literal("revoke_override"), findingId: z.string().min(1).max(200) }),
  z.object({
    op: z.literal("add_annotation"),
    statement: z.string().min(1).max(1000),
    affects: z.array(z.string().max(120)).max(50).default([]),
  }),
]);
export type ArchitectureEdit = z.infer<typeof architectureEditSchema>;

export class ArchitectureEditError extends Error {}

function uniqueNoteId(ir: ArchitectureIR, version: number) {
  let n = ir.assumptions.length + 1;
  while (ir.assumptions.some((a) => a.id === `note_${version}_${n}`)) n++;
  return `note_${version}_${n}`;
}

export type EditContext = {
  userId: string;
  at: Date;
  version: number;
  /** Requirement facts and disabled rules, so overrides are checked against the same findings the user sees. */
  validation?: ValidateOptions;
};

const userSpecified = (c: EditContext): Provenance => ({
  state: "specified",
  source: { kind: "user", ref: c.userId },
  evidence: [],
  revision: c.version,
});
const approvedFrom = (p: Provenance, c: EditContext): Provenance => ({
  ...p,
  state: "approved",
  decidedBy: c.userId,
  decidedAt: c.at.toISOString(),
  revision: c.version,
});

function resource(ir: ArchitectureIR, rid: string): Resource {
  const r = ir.resources.find((x) => x.id === rid && x.provenance.state !== "rejected");
  if (!r) throw new ArchitectureEditError(`Resource "${rid}" does not exist.`);
  return r;
}

/** Applies edits to a copy and returns the new, schema-valid version. Throws ArchitectureEditError on invalid input. */
export function applyArchitectureEdits(
  base: ArchitectureIR,
  edits: ArchitectureEdit[],
  c: EditContext,
): { ir: ArchitectureIR; approved: string[] } {
  const ir: ArchitectureIR = structuredClone(base);
  const approved: string[] = [];
  for (const e of edits) {
    switch (e.op) {
      case "set_property": {
        const r = resource(ir, e.resourceId);
        const spec = CATALOG[r.kind].properties[e.key];
        if (!spec)
          throw new ArchitectureEditError(`"${e.key}" is not a property of ${CATALOG[r.kind].label}.`);
        r.properties[e.key] = { value: e.value, provenance: userSpecified(c) };
        break;
      }
      case "clear_property": {
        const r = resource(ir, e.resourceId);
        r.properties[e.key] = {
          provenance: {
            state: "unknown",
            source: { kind: "user", ref: c.userId },
            evidence: [],
            revision: c.version,
          },
        };
        break;
      }
      case "approve_property": {
        const r = resource(ir, e.resourceId);
        const t = r.properties[e.key];
        if (!t || t.value === undefined)
          throw new ArchitectureEditError(`${r.name}: ${e.key} has no value to approve.`);
        r.properties[e.key] = { value: t.value, provenance: approvedFrom(t.provenance, c) };
        approved.push(`${r.id}.${e.key}`);
        break;
      }
      case "approve_all_proposed": {
        for (const r of ir.resources) {
          if (r.provenance.state === "rejected") continue;
          if (r.provenance.state === "proposed" || r.provenance.state === "inferred")
            r.provenance = approvedFrom(r.provenance, c);
          for (const [k, t] of Object.entries(r.properties)) {
            if (
              (t.provenance.state === "proposed" || t.provenance.state === "inferred") &&
              t.value !== undefined
            ) {
              r.properties[k] = { value: t.value, provenance: approvedFrom(t.provenance, c) };
              approved.push(`${r.id}.${k}`);
            }
          }
        }
        for (const rel of ir.relationships) {
          if (rel.provenance.state === "proposed" || rel.provenance.state === "inferred")
            rel.provenance = approvedFrom(rel.provenance, c);
          if (
            rel.port &&
            (rel.port.provenance.state === "proposed" || rel.port.provenance.state === "inferred") &&
            rel.port.value !== undefined
          ) {
            rel.port = { value: rel.port.value, provenance: approvedFrom(rel.port.provenance, c) };
          }
        }
        if (ir.provider.region.provenance.state === "proposed" && ir.provider.region.value)
          ir.provider.region.provenance = approvedFrom(ir.provider.region.provenance, c);
        break;
      }
      case "add_resource": {
        if (ir.resources.some((r) => r.id === e.resource.id))
          throw new ArchitectureEditError(`A resource with id "${e.resource.id}" already exists.`);
        const spec = CATALOG[e.resource.kind];
        if (e.resource.parentId) {
          const parent = resource(ir, e.resource.parentId);
          if (!spec.parents.includes(parent.kind))
            throw new ArchitectureEditError(
              `${spec.label} cannot be placed inside ${CATALOG[parent.kind].label}.`,
            );
        }
        // New resources start with every required property explicitly unknown — never defaulted.
        const properties: Resource["properties"] = {};
        for (const [k, p] of Object.entries(spec.properties)) {
          if (p.required)
            properties[k] = {
              provenance: {
                state: "unknown",
                source: { kind: "user", ref: c.userId },
                evidence: [],
                revision: c.version,
              },
            };
        }
        ir.resources.push({ ...e.resource, properties, provenance: userSpecified(c) });
        break;
      }
      case "remove_resource": {
        resource(ir, e.resourceId);
        if (ir.resources.some((r) => r.parentId === e.resourceId && r.provenance.state !== "rejected")) {
          throw new ArchitectureEditError("Move or remove the resources inside it first.");
        }
        ir.resources = ir.resources.filter((r) => r.id !== e.resourceId);
        ir.relationships = ir.relationships.filter((r) => r.from !== e.resourceId && r.to !== e.resourceId);
        break;
      }
      case "rename_resource":
        resource(ir, e.resourceId).name = e.name;
        break;
      case "set_parent": {
        const r = resource(ir, e.resourceId);
        if (e.parentId === null) delete r.parentId;
        else {
          const parent = resource(ir, e.parentId);
          if (!CATALOG[r.kind].parents.includes(parent.kind))
            throw new ArchitectureEditError(
              `${CATALOG[r.kind].label} cannot be placed inside ${CATALOG[parent.kind].label}.`,
            );
          r.parentId = e.parentId;
        }
        break;
      }
      case "move":
        resource(ir, e.resourceId).layout = { x: e.x, y: e.y };
        break;
      case "add_relationship": {
        const from = resource(ir, e.from);
        const to = resource(ir, e.to);
        if (from.id === to.id) throw new ArchitectureEditError("A resource cannot connect to itself.");
        if (!relationshipAllowed(e.type, from.kind, to.kind)) {
          throw new ArchitectureEditError(
            `"${e.type.replace(/_/g, " ")}" is not a valid connection from ${CATALOG[from.kind].label} to ${CATALOG[to.kind].label}.`,
          );
        }
        const rid = `${e.from}-${e.type}-${e.to}`.replace(/_/g, "-");
        if (ir.relationships.some((r) => r.id === rid))
          throw new ArchitectureEditError("That connection already exists.");
        ir.relationships.push({
          id: rid,
          type: e.type,
          from: e.from,
          to: e.to,
          ...(e.port ? { port: { value: e.port, provenance: userSpecified(c) } } : {}),
          provenance: userSpecified(c),
        });
        break;
      }
      case "remove_relationship":
        if (!ir.relationships.some((r) => r.id === e.relationshipId))
          throw new ArchitectureEditError("That connection does not exist.");
        ir.relationships = ir.relationships.filter((r) => r.id !== e.relationshipId);
        break;
      case "approve_item": {
        if (e.target === "resource") {
          const r = resource(ir, e.id);
          if (r.provenance.state === "proposed" || r.provenance.state === "inferred")
            r.provenance = approvedFrom(r.provenance, c);
        } else {
          const rel = ir.relationships.find((x) => x.id === e.id);
          if (!rel) throw new ArchitectureEditError("That connection does not exist.");
          if (rel.provenance.state === "proposed" || rel.provenance.state === "inferred")
            rel.provenance = approvedFrom(rel.provenance, c);
        }
        approved.push(`${e.target}:${e.id}`);
        break;
      }
      case "resolve_annotation": {
        const a = ir.assumptions.find((x) => x.id === e.annotationId);
        if (!a) throw new ArchitectureEditError("That note does not exist.");
        if (e.resolution === "remove") ir.assumptions = ir.assumptions.filter((x) => x.id !== e.annotationId);
        else a.provenance = approvedFrom(a.provenance, c);
        break;
      }
      case "override_finding": {
        const current = validateArchitecture(ir, c.validation).findings.find((f) => f.id === e.findingId);
        if (!current)
          throw new ArchitectureEditError("That finding no longer exists; revalidate and try again.");
        if (!current.overridable)
          throw new ArchitectureEditError(
            `${current.ruleId} cannot be overridden. Change the architecture to resolve it.`,
          );
        ir.overrides = ir.overrides.filter((o) => o.findingId !== e.findingId);
        ir.overrides.push({
          findingId: current.id,
          ruleId: current.ruleId,
          ruleVersion: current.ruleVersion,
          evidenceHash: evidenceHash(current.evidence),
          reason: e.reason,
          by: c.userId,
          at: c.at.toISOString(),
        });
        break;
      }
      case "revoke_override":
        if (!ir.overrides.some((o) => o.findingId === e.findingId))
          throw new ArchitectureEditError("There is no override for that finding.");
        ir.overrides = ir.overrides.filter((o) => o.findingId !== e.findingId);
        break;
      case "add_annotation":
        ir.assumptions.push({
          id: uniqueNoteId(ir, c.version),
          statement: e.statement,
          affects: e.affects,
          provenance: userSpecified(c),
        });
        break;
    }
  }
  ir.version = c.version;
  const parsed = architectureIrSchema.safeParse(ir);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ArchitectureEditError(
      `The edit produced an invalid architecture: ${issue?.path.join(".")} ${issue?.message}`,
    );
  }
  return { ir: parsed.data, approved };
}

export type ArchitectureDiff = {
  added: { id: string; kind: string; name: string }[];
  removed: { id: string; kind: string; name: string }[];
  changed: {
    id: string;
    name: string;
    properties: { key: string; from: unknown; to: unknown; fromState: string; toState: string }[];
    renamed?: { from: string; to: string };
    moved?: boolean;
    reparented?: { from?: string; to?: string };
  }[];
  relationshipsAdded: string[];
  relationshipsRemoved: string[];
};

/** Deterministic comparison between two architecture versions (VIS-04 version comparison). */
export function diffArchitectures(a: ArchitectureIR, b: ArchitectureIR): ArchitectureDiff {
  const am = new Map(a.resources.map((r) => [r.id, r]));
  const bm = new Map(b.resources.map((r) => [r.id, r]));
  const pick = (r: Resource) => ({ id: r.id, kind: r.kind, name: r.name });
  const changed: ArchitectureDiff["changed"] = [];
  for (const [rid, rb] of bm) {
    const ra = am.get(rid);
    if (!ra) continue;
    const keys = [...new Set([...Object.keys(ra.properties), ...Object.keys(rb.properties)])].sort();
    const props = keys
      .map((k) => ({ key: k, a: ra.properties[k], b: rb.properties[k] }))
      .filter(
        ({ a: x, b: y }) =>
          JSON.stringify(x?.value) !== JSON.stringify(y?.value) ||
          x?.provenance.state !== y?.provenance.state,
      )
      .map(({ key, a: x, b: y }) => ({
        key,
        from: x?.value,
        to: y?.value,
        fromState: x?.provenance.state ?? "absent",
        toState: y?.provenance.state ?? "absent",
      }));
    const entry: ArchitectureDiff["changed"][number] = { id: rid, name: rb.name, properties: props };
    if (ra.name !== rb.name) entry.renamed = { from: ra.name, to: rb.name };
    if (JSON.stringify(ra.layout) !== JSON.stringify(rb.layout)) entry.moved = true;
    if (ra.parentId !== rb.parentId) entry.reparented = { from: ra.parentId, to: rb.parentId };
    if (props.length || entry.renamed || entry.moved || entry.reparented) changed.push(entry);
  }
  const ar = new Set(a.relationships.map((r) => r.id));
  const br = new Set(b.relationships.map((r) => r.id));
  return {
    added: b.resources.filter((r) => !am.has(r.id)).map(pick),
    removed: a.resources.filter((r) => !bm.has(r.id)).map(pick),
    changed: changed.sort((x, y) => x.id.localeCompare(y.id)),
    relationshipsAdded: [...br].filter((x) => !ar.has(x)).sort(),
    relationshipsRemoved: [...ar].filter((x) => !br.has(x)).sort(),
  };
}
