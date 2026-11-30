import { XMLParser } from "fast-xml-parser";
import {
  ARCHITECTURE_IR_VERSION,
  architectureIrSchema,
  type ArchitectureIR,
  type Relationship,
  type Resource,
} from "../ir/architecture-ir";
import {
  allowedRelationshipTypes,
  CATALOG,
  RELATIONSHIP_TYPES,
  type RelationshipType,
  type ResourceKind,
} from "../ir/catalog";
import type { Provenance } from "../ir/provenance";

/**
 * draw.io / diagrams.net import (VIS-05). Pure mapping from diagram XML to Architecture IR:
 *  - recognized AWS shapes become resources whose provenance is `inferred` from the document (ARCH-010 asks the
 *    user to review them); required properties stay `unknown` unless the diagram states them (CIDR, AZ name);
 *  - connectors become typed relationships only when the catalog allows exactly one meaningful type (or the
 *    connector label names an allowed type); everything else is reported, never guessed;
 *  - unrecognized shapes and dropped connectors are preserved as review notes in the IR.
 * Compressed diagrams need an inflate function (the API passes node:zlib's inflateRawSync).
 */
export type DrawioImportSummary = {
  diagramName: string | null;
  recognized: { id: string; kind: ResourceKind; name: string; shape: string }[];
  relationships: { id: string; type: RelationshipType; from: string; to: string }[];
  unmapped: { cellId: string; label: string; shape: string }[];
  unresolvedProperties: string[];
  warnings: string[];
  boundaries: string[];
};

export class DrawioImportError extends Error {}

type Cell = {
  id: string;
  value: string;
  style: Record<string, string>;
  styleText: string;
  vertex: boolean;
  edge: boolean;
  parent?: string;
  source?: string;
  target?: string;
  geo: { x: number; y: number; w: number; h: number };
};

type Mapping =
  | { type: "resource"; kind: ResourceKind; tier?: "public" | "private"; launchType?: string; note?: string }
  | { type: "boundary"; boundary: "az" | "region" | "cloud" };

const SHAPES: Record<string, Mapping> = {};
const res = (
  kind: ResourceKind,
  names: string[],
  extra: Partial<Extract<Mapping, { type: "resource" }>> = {},
) => {
  for (const n of names) SHAPES[n] = { type: "resource", kind, ...extra };
};
res("aws.vpc", ["group_vpc", "group_vpc2", "vpc", "virtual_private_cloud"]);
res("aws.subnet", ["group_public_subnet"], { tier: "public" });
res("aws.subnet", ["group_private_subnet"], { tier: "private" });
res("aws.subnet", ["group_subnet", "subnet"]);
res("aws.internet_gateway", ["internet_gateway"]);
res("aws.nat_gateway", ["nat_gateway"]);
res("aws.route_table", ["route_table"]);
res("aws.security_group", ["group_security_group", "security_group"]);
res("aws.alb", ["application_load_balancer"]);
res("aws.alb", ["elastic_load_balancing"], {
  note: "Generic Elastic Load Balancing icon mapped to an Application Load Balancer (the only load balancer in the catalog).",
});
res("aws.ecs_cluster", ["ecs", "elastic_container_service"]);
res("aws.ecs_service", ["ecs_service", "fargate"], { launchType: "FARGATE" });
res("aws.ecs_task_definition", ["ecs_task", "ecs_task_definition"]);
res("aws.ecr_repository", ["ecr", "elastic_container_registry", "ecr_registry", "registry"]);
res("aws.rds_postgres", ["rds_postgresql_instance", "postgresql_instance"]);
res("aws.rds_postgres", ["rds", "rds_instance", "aurora"], {
  note: "Generic RDS icon mapped to RDS PostgreSQL (the only database engine in the catalog).",
});
res("aws.s3_bucket", ["s3", "simple_storage_service", "bucket", "bucket_with_objects"]);
res("aws.iam_role", ["role", "iam_role", "identity_and_access_management"]);
res("aws.autoscaling_group", [
  "auto_scaling2",
  "auto_scaling",
  "ec2_auto_scaling",
  "auto_scaling_group",
  "group_auto_scaling_group",
]);
res("aws.eks_cluster", ["eks", "elastic_kubernetes_service", "eks_cloud"]);
SHAPES.group_availability_zone = { type: "boundary", boundary: "az" };
SHAPES.group_region = { type: "boundary", boundary: "region" };
SHAPES.group_aws_cloud = { type: "boundary", boundary: "cloud" };
SHAPES.group_aws_cloud_alt = { type: "boundary", boundary: "cloud" };

const AZ_RE = /\b([a-z]{2}(?:-[a-z]+)+-\d[a-z])\b/;
const REGION_RE = /\b([a-z]{2}(?:-[a-z]+)+-\d)\b/;
const CIDR_RE = /\b(\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2})\b/;

function parseStyle(style: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of style.split(";")) {
    if (!part) continue;
    const i = part.indexOf("=");
    if (i === -1) out[part] = "1";
    else out[part.slice(0, i)] = part.slice(i + 1);
  }
  return out;
}

function shapeName(style: Record<string, string>): string {
  const raw = style.resIcon ?? style.grIcon ?? style.shape ?? "";
  return raw.replace(/^mxgraph\.aws\d\./, "");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function plainText(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(#\d+|[a-z]+);/gi, (m, e: string) =>
      e.startsWith("#") ? String.fromCharCode(Number(e.slice(1))) : (ENTITIES[e.toLowerCase()] ?? m),
    )
    .replace(/\s+/g, " ")
    .trim();
}

/** Decodes a compressed `<diagram>` payload (base64 → raw deflate → URI-encoded XML). */
export function decodeDiagramPayload(payload: string, inflateRaw: (data: Uint8Array) => string): string {
  const bin = atob(payload.trim());
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const text = inflateRaw(bytes);
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function readCells(
  xml: string,
  inflateRaw?: (data: Uint8Array) => string,
): { cells: Cell[]; name: string | null } {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "",
    preserveOrder: false,
    isArray: (name) => ["diagram", "mxCell", "object", "UserObject"].includes(name),
    processEntities: true,
    htmlEntities: true,
  });
  let doc: Record<string, unknown>;
  try {
    doc = parser.parse(xml) as Record<string, unknown>;
  } catch (e) {
    throw new DrawioImportError(`The file is not valid XML: ${(e as Error).message}`);
  }
  let model = doc.mxGraphModel as Record<string, unknown> | undefined;
  let name: string | null = null;
  const file = doc.mxfile as Record<string, unknown> | undefined;
  if (!model && file) {
    const diagrams = (file.diagram as Record<string, unknown>[] | undefined) ?? [];
    const first = diagrams[0];
    if (!first) throw new DrawioImportError("The draw.io file has no diagram.");
    name = (first.name as string | undefined) ?? null;
    if (first.mxGraphModel) model = first.mxGraphModel as Record<string, unknown>;
    else {
      const payload = typeof first["#text"] === "string" ? (first["#text"] as string) : "";
      if (!payload.trim()) throw new DrawioImportError("The diagram is empty.");
      if (!inflateRaw) throw new DrawioImportError("This diagram is compressed and cannot be decoded here.");
      let inner: string;
      try {
        inner = decodeDiagramPayload(payload, inflateRaw);
      } catch {
        throw new DrawioImportError("The compressed diagram could not be decoded.");
      }
      return { cells: readCells(inner, inflateRaw).cells, name };
    }
  }
  if (!model) throw new DrawioImportError("No draw.io diagram (mxGraphModel) was found in the file.");
  const root = (model.root as Record<string, unknown> | undefined) ?? {};
  const raw: Record<string, unknown>[] = [];
  for (const c of (root.mxCell as Record<string, unknown>[] | undefined) ?? []) raw.push(c);
  for (const key of ["object", "UserObject"]) {
    for (const o of (root[key] as Record<string, unknown>[] | undefined) ?? []) {
      const inner = ((o.mxCell as Record<string, unknown>[] | undefined) ?? [])[0] ?? {};
      raw.push({ ...inner, id: o.id, value: o.label ?? o.value ?? "" });
    }
  }
  const cells = raw.map<Cell>((c) => {
    const g = (c.mxGeometry as Record<string, string> | undefined) ?? {};
    const styleText = String(c.style ?? "");
    return {
      id: String(c.id ?? ""),
      value: plainText(String(c.value ?? "")),
      style: parseStyle(styleText),
      styleText,
      vertex: String(c.vertex ?? "") === "1",
      edge: String(c.edge ?? "") === "1",
      parent: c.parent ? String(c.parent) : undefined,
      source: c.source ? String(c.source) : undefined,
      target: c.target ? String(c.target) : undefined,
      geo: {
        x: Number(g.x ?? 0) || 0,
        y: Number(g.y ?? 0) || 0,
        w: Number(g.width ?? 0) || 0,
        h: Number(g.height ?? 0) || 0,
      },
    };
  });
  return { cells, name };
}

function slug(text: string, fallback: string): string {
  const s = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
  return /^[a-z]/.test(s) ? s : `${fallback}${s ? `_${s}` : ""}`.slice(0, 60);
}

export type DrawioImportInput = {
  xml: string;
  fileName: string;
  projectId: string;
  version: number;
  requirementsRevision: number;
  userId: string;
  inflateRaw?: (data: Uint8Array) => string;
};

export function importDrawio(input: DrawioImportInput): { ir: ArchitectureIR; summary: DrawioImportSummary } {
  const { cells, name } = readCells(input.xml, input.inflateRaw);
  const byId = new Map(cells.map((c) => [c.id, c]));
  const ref = (cellId: string) => `drawio:${input.fileName}#${cellId}`.slice(0, 200);
  const inferred = (cellId: string, rationale: string): Provenance => ({
    state: "inferred",
    source: { kind: "document", ref: ref(cellId) },
    rationale,
    evidence: [],
    revision: input.version,
  });
  const unknown = (cellId: string): Provenance => ({
    state: "unknown",
    source: { kind: "document", ref: ref(cellId) },
    evidence: [],
    revision: input.version,
  });

  // Absolute geometry (draw.io child coordinates are relative to their container).
  const abs = new Map<string, { x: number; y: number; w: number; h: number }>();
  const absOf = (c: Cell, depth = 0): { x: number; y: number; w: number; h: number } => {
    const cached = abs.get(c.id);
    if (cached) return cached;
    const parent = c.parent ? byId.get(c.parent) : undefined;
    const p = parent && parent.vertex && depth < 50 ? absOf(parent, depth + 1) : { x: 0, y: 0, w: 0, h: 0 };
    const out = { x: p.x + c.geo.x, y: p.y + c.geo.y, w: c.geo.w, h: c.geo.h };
    abs.set(c.id, out);
    return out;
  };

  const summary: DrawioImportSummary = {
    diagramName: name,
    recognized: [],
    relationships: [],
    unmapped: [],
    unresolvedProperties: [],
    warnings: [],
    boundaries: [],
  };
  const resources: Resource[] = [];
  const relationships: Relationship[] = [];
  const notes: ArchitectureIR["assumptions"] = [];
  const cellToResource = new Map<string, Resource>();
  const usedIds = new Set<string>();
  const azBoxes: { cell: Cell; az?: string }[] = [];
  let region: string | undefined;
  let regionCell: string | undefined;

  const note = (cellId: string, statement: string, affects: string[] = []) =>
    notes.push({
      id: `import_${notes.length + 1}`,
      statement: statement.slice(0, 1000),
      affects,
      provenance: inferred(cellId, "Recorded during draw.io import for review."),
    });

  for (const c of cells.filter((x) => x.vertex)) {
    const shape = shapeName(c.style);
    let mapping = SHAPES[shape];
    // Availability Zones are usually drawn as plain dashed groups labelled with the AZ.
    if (
      !mapping &&
      (AZ_RE.test(c.value) || /availability zone/i.test(c.value)) &&
      c.geo.w > 0 &&
      !/aws\d/.test(c.style.shape ?? "")
    )
      mapping = { type: "boundary", boundary: "az" };
    if (mapping?.type === "boundary") {
      summary.boundaries.push(
        `${mapping.boundary === "az" ? "Availability Zone" : mapping.boundary === "region" ? "Region" : "AWS Cloud"}: ${c.value || "(unlabelled)"}`,
      );
      if (mapping.boundary === "az") azBoxes.push({ cell: c, az: c.value.match(AZ_RE)?.[1] });
      if (mapping.boundary === "region") {
        const r = c.value.match(REGION_RE)?.[1];
        if (r) {
          region = r;
          regionCell = c.id;
        } else
          summary.warnings.push(
            `Region boundary "${c.value || "(unlabelled)"}" does not name an AWS region; the region stays unknown.`,
          );
      }
      continue;
    }
    if (!mapping) {
      if (!c.value && !c.style.shape?.includes("aws")) continue; // pure decoration (lines, empty boxes)
      const label = c.value || "(unlabelled shape)";
      summary.unmapped.push({ cellId: c.id, label, shape: shape || "text" });
      note(
        c.id,
        shape && shape.length && c.style.shape?.includes("aws")
          ? `Unmapped AWS shape "${shape}" labelled "${label}" is not in the Atlas catalog.`
          : `Diagram text: "${label}".`,
      );
      continue;
    }
    const spec = CATALOG[mapping.kind];
    const cidr = c.value.match(CIDR_RE)?.[1];
    const label = c.value.replace(CIDR_RE, "").replace(/\s+/g, " ").trim() || spec.label;
    let id = slug(label, mapping.kind.replace("aws.", ""));
    for (let n = 2; usedIds.has(id); n++) id = `${slug(label, "r").slice(0, 55)}_${n}`;
    usedIds.add(id);
    const properties: Resource["properties"] = {};
    for (const [key, p] of Object.entries(spec.properties)) {
      if (!p.required) continue;
      properties[key] = { provenance: unknown(c.id) };
    }
    if (cidr && spec.properties.cidr_block)
      properties.cidr_block = {
        value: cidr,
        provenance: inferred(c.id, `CIDR written in the diagram label "${c.value}".`),
      };
    if (mapping.tier && spec.properties.tier)
      properties.tier = {
        value: mapping.tier,
        provenance: inferred(c.id, `Drawn as a ${mapping.tier} subnet group.`),
      };
    if (mapping.launchType && spec.properties.launch_type)
      properties.launch_type = {
        value: mapping.launchType,
        provenance: inferred(c.id, `Drawn with the ${shape} icon.`),
      };
    const a = absOf(c);
    const r: Resource = {
      id,
      kind: mapping.kind,
      name: label.slice(0, 120),
      properties,
      layout: { x: Math.round(a.x), y: Math.round(a.y) },
      provenance: inferred(
        c.id,
        `Mapped from draw.io shape "${shape}"${mapping.note ? `. ${mapping.note}` : ""}.`,
      ),
    };
    resources.push(r);
    cellToResource.set(c.id, r);
    summary.recognized.push({ id, kind: mapping.kind, name: r.name, shape });
    if (mapping.note) summary.warnings.push(`${r.name}: ${mapping.note}`);
  }

  // Placement: the smallest VPC/subnet that contains the shape's centre, if the catalog allows it.
  const containers = resources.filter((r) => r.kind === "aws.vpc" || r.kind === "aws.subnet");
  const boxOf = (r: Resource) => {
    const cellId = [...cellToResource.entries()].find(([, v]) => v === r)![0];
    return absOf(byId.get(cellId)!);
  };
  const inside = (
    b: { x: number; y: number; w: number; h: number },
    o: { x: number; y: number; w: number; h: number },
  ) => {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    return cx > o.x && cx < o.x + o.w && cy > o.y && cy < o.y + o.h && (o.w > b.w || o.h > b.h);
  };
  for (const r of resources) {
    const spec = CATALOG[r.kind];
    const b = boxOf(r);
    const candidates = containers
      .filter((cont) => cont !== r && inside(b, boxOf(cont)))
      .sort((x, y) => boxOf(x).w * boxOf(x).h - boxOf(y).w * boxOf(y).h);
    const parent = candidates.find((cont) => spec.parents.includes(cont.kind));
    if (parent) r.parentId = parent.id;
    else if (spec.parentRequired)
      summary.warnings.push(
        `${r.name} (${spec.label}) must sit inside a ${spec.parents.map((k) => CATALOG[k].label).join(" or ")}; place it on the canvas.`,
      );
    if (r.kind === "aws.subnet") {
      const az = azBoxes
        .filter((z) => inside(b, absOf(z.cell)))
        .sort((x, y) => absOf(x.cell).w - absOf(y.cell).w)[0];
      if (az?.az)
        r.properties.availability_zone = {
          value: az.az,
          provenance: inferred(az.cell.id, `Inside the Availability Zone group "${az.cell.value}".`),
        };
      else if (az)
        summary.warnings.push(
          `${r.name}: the Availability Zone group "${az.cell.value}" does not name an AZ (e.g. eu-west-1a); availability_zone stays unknown.`,
        );
    }
  }

  // Connectors.
  for (const e of cells.filter((x) => x.edge)) {
    const from = e.source ? cellToResource.get(e.source) : undefined;
    const to = e.target ? cellToResource.get(e.target) : undefined;
    const describe = (cellId?: string) => (cellId ? byId.get(cellId)?.value || cellId : "nothing");
    if (!e.source || !e.target) {
      summary.warnings.push(
        `A connector${e.value ? ` labelled "${e.value}"` : ""} is not attached at both ends and was not imported.`,
      );
      continue;
    }
    if (!from || !to) {
      summary.warnings.push(
        `Connector ${describe(e.source)} → ${describe(e.target)} touches a shape that was not imported; it was not imported.`,
      );
      continue;
    }
    const allowed = allowedRelationshipTypes(from.kind, to.kind);
    const named = RELATIONSHIP_TYPES.find((t) => e.value.toLowerCase().replace(/[\s-]+/g, "_") === t);
    let type: RelationshipType | undefined;
    let why = "";
    if (named) {
      if (allowed.includes(named)) {
        type = named;
        why = `Connector labelled "${e.value}".`;
      } else {
        summary.warnings.push(
          `Connector ${from.name} → ${to.name} is labelled "${e.value}", which the catalog does not allow between ${CATALOG[from.kind].label} and ${CATALOG[to.kind].label}; it was not imported.`,
        );
        continue;
      }
    } else {
      // An unlabelled arrow is imported only when it can mean exactly one specific thing; a bare
      // "depends on" is never assumed.
      const meaningful = allowed.filter((t) => t !== "depends_on");
      if (meaningful.length === 1) {
        type = meaningful[0];
        why = `The only connection type the catalog allows from ${CATALOG[from.kind].label} to ${CATALOG[to.kind].label}.`;
      }
    }
    if (!type) {
      summary.warnings.push(
        allowed.filter((t) => t !== "depends_on").length
          ? `Connector ${from.name} → ${to.name} could be ${allowed.map((t) => t.replace(/_/g, " ")).join(" or ")}; connect them on the canvas to choose.`
          : `Connector ${from.name} → ${to.name} is not a valid connection between ${CATALOG[from.kind].label} and ${CATALOG[to.kind].label}; it was not imported.`,
      );
      continue;
    }
    const id = `${from.id}-${type}-${to.id}`.replace(/_/g, "-").slice(0, 100);
    if (relationships.some((x) => x.id === id)) continue;
    relationships.push({ id, type, from: from.id, to: to.id, provenance: inferred(e.id, why) });
    summary.relationships.push({ id, type, from: from.id, to: to.id });
  }

  for (const w of summary.warnings) note("warnings", w);
  for (const r of resources)
    for (const [k, t] of Object.entries(r.properties))
      if (t.provenance.state === "unknown") summary.unresolvedProperties.push(`${r.id}.${k}`);
  if (!region) summary.unresolvedProperties.unshift("provider.region");
  if (!resources.length) throw new DrawioImportError("No supported AWS resources were found in the diagram.");

  const ir: ArchitectureIR = {
    schemaVersion: ARCHITECTURE_IR_VERSION,
    projectId: input.projectId,
    version: input.version,
    requirementsRevision: input.requirementsRevision,
    provider: {
      name: "aws",
      region: region
        ? { value: region, provenance: inferred(regionCell!, `Region boundary labelled ${region}.`) }
        : { provenance: unknown("region") },
      terraformProviderConstraint: "~> 6.0",
    },
    resources,
    relationships,
    assumptions: notes.slice(0, 200),
    decisions: [],
    overrides: [],
  };
  const parsed = architectureIrSchema.safeParse(ir);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new DrawioImportError(
      `The imported diagram could not be represented: ${issue?.path.join(".")} ${issue?.message}`,
    );
  }
  return { ir: parsed.data, summary };
}
