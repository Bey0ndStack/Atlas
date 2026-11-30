/**
 * Pure mapping from Architecture IR to canvas nodes and edges (VIS-01). Positions are stored in the IR as
 * absolute canvas coordinates (`resource.layout`); React Flow needs child positions relative to their parent, so
 * this module converts both ways. Containers (VPC, Availability Zone, subnet) are sized to fit their children.
 * Availability Zones are a visual grouping derived from each subnet's `availability_zone`; they are not IR objects.
 * No architecture rules live here: placement and connection validity come from @atlas/domain.
 */
import { CATALOG, LAYER_OF, type ArchitectureIR, type Finding, type Resource } from "@atlas/domain";

export const NODE_W = 184;
export const NODE_H = 52;
const GAP = 14;
const PAD = 14;
const HEADER = 30;
const COL_W = NODE_W + 2 * PAD;

export type Box = { x: number; y: number; w: number; h: number };
export type Severity = "blocking" | "review" | null;

export type ResourceNodeData = {
  kind: "resource";
  resource: Resource;
  label: string;
  typeLabel: string;
  severity: Severity;
  /** Number of current findings that name this resource (all severities). */
  findingCount: number;
  dimmed: boolean;
};
export type GroupNodeData = {
  kind: "vpc" | "subnet" | "az";
  label: string;
  detail: string;
  tier?: string;
  resource?: Resource;
  severity: Severity;
  dimmed: boolean;
};
export type CanvasNode = {
  id: string;
  type: "resource" | "group";
  position: { x: number; y: number };
  parentId?: string;
  data: ResourceNodeData | GroupNodeData;
  width?: number;
  height?: number;
  style?: Record<string, number | string>;
  draggable?: boolean;
  selectable?: boolean;
  connectable?: boolean;
  zIndex?: number;
};
export type CanvasEdge = {
  id: string;
  source: string;
  target: string;
  label: string;
  data: { type: string; state: string; network: boolean };
};

const isContainer = (r: Resource) => r.kind === "aws.vpc" || r.kind === "aws.subnet";
const azOf = (r: Resource) =>
  typeof r.properties.availability_zone?.value === "string"
    ? (r.properties.availability_zone.value as string)
    : null;
export const azNodeId = (vpcId: string, az: string) => `az:${vpcId}:${az}`;
const LAYER_ORDER = { network: 0, compute: 1, data: 2 } as const;
const byLayer = (a: Resource, b: Resource) =>
  LAYER_ORDER[LAYER_OF[a.kind]] - LAYER_ORDER[LAYER_OF[b.kind]] ||
  a.kind.localeCompare(b.kind) ||
  a.id.localeCompare(b.id);

/** A relationship that only wires networking (subnet placement, route associations); hidden by default. */
export function isNetworkWiring(ir: ArchitectureIR, rel: ArchitectureIR["relationships"][number]) {
  const to = ir.resources.find((r) => r.id === rel.to);
  return (
    rel.type === "associated_with" ||
    rel.type === "routes_via" ||
    (rel.type === "uses" && to?.kind === "aws.subnet")
  );
}

/**
 * Absolute boxes for every resource and AZ band. Stored layouts win; everything else gets a deterministic
 * automatic position, so an IR without layout (e.g. a generated alternative) always renders the same way.
 */
export function computeBoxes(ir: ArchitectureIR): {
  boxes: Map<string, Box>;
  azs: Map<string, { vpcId: string; az: string; subnets: string[] }>;
} {
  const active = ir.resources.filter((r) => r.provenance.state !== "rejected");
  const children = (id: string | undefined) => active.filter((r) => r.parentId === id).sort(byLayer);
  const boxes = new Map<string, Box>();
  const azs = new Map<string, { vpcId: string; az: string; subnets: string[] }>();
  const at = (r: Resource, x: number, y: number) => (r.layout ? { x: r.layout.x, y: r.layout.y } : { x, y });

  // Leaf sizes first (containers are sized after their children are placed).
  const place = (r: Resource, x: number, y: number) => {
    const p = at(r, x, y);
    boxes.set(r.id, { x: p.x, y: p.y, w: NODE_W, h: NODE_H });
  };
  const fit = (id: string, origin: { x: number; y: number }, minW: number, minH: number) => {
    const inner = [...boxes.entries()].filter(([k]) => descendantOf(k, id));
    let right = origin.x + minW;
    let bottom = origin.y + minH;
    for (const [, b] of inner) {
      right = Math.max(right, b.x + b.w + PAD);
      bottom = Math.max(bottom, b.y + b.h + PAD);
    }
    boxes.set(id, { x: origin.x, y: origin.y, w: right - origin.x, h: bottom - origin.y });
  };
  const parentOf = new Map(active.map((r) => [r.id, r.parentId]));
  const descendantOf = (id: string, ancestor: string): boolean => {
    let cur = parentOf.get(id);
    for (let i = 0; cur && i < 50; i++) {
      if (cur === ancestor) return true;
      cur = parentOf.get(cur);
    }
    return false;
  };

  let cursorX = 0;
  const topLevel = children(undefined);
  for (const vpc of topLevel.filter((r) => r.kind === "aws.vpc")) {
    const origin = at(vpc, cursorX, 0);
    const subnets = children(vpc.id).filter((r) => r.kind === "aws.subnet");
    const zones = [...new Set(subnets.map((s) => azOf(s) ?? "unassigned"))].sort();
    let colBottom = origin.y + HEADER;
    zones.forEach((zone, zi) => {
      const colX = origin.x + PAD + zi * (COL_W + GAP + 2 * PAD);
      let y = origin.y + HEADER + HEADER;
      const inZone = subnets
        .filter((s) => (azOf(s) ?? "unassigned") === zone)
        .sort(
          (a, b) =>
            String(b.properties.tier?.value ?? "").localeCompare(String(a.properties.tier?.value ?? "")) ||
            a.id.localeCompare(b.id),
        );
      for (const sn of inZone) {
        const sp = at(sn, colX + PAD, y);
        let iy = sp.y + HEADER;
        for (const c of children(sn.id)) {
          place(c, sp.x + PAD, iy);
          iy += NODE_H + GAP;
        }
        fit(sn.id, sp, COL_W, HEADER + NODE_H + PAD);
        y = boxes.get(sn.id)!.y + boxes.get(sn.id)!.h + GAP;
      }
      if (zone !== "unassigned")
        azs.set(azNodeId(vpc.id, zone), { vpcId: vpc.id, az: zone, subnets: inZone.map((s) => s.id) });
      colBottom = Math.max(colBottom, y);
    });
    // VPC-level resources in a grid below the AZ columns.
    const others = children(vpc.id).filter((r) => r.kind !== "aws.subnet");
    const cols = Math.max(2, zones.length + 1);
    others.forEach((r, i) => {
      place(
        r,
        origin.x + PAD + (i % cols) * (NODE_W + GAP),
        colBottom + GAP + Math.floor(i / cols) * (NODE_H + GAP),
      );
    });
    for (const r of others.filter(isContainer)) fit(r.id, boxes.get(r.id)!, NODE_W, NODE_H);
    fit(vpc.id, origin, Math.max(cols * (NODE_W + GAP) + PAD, 320), HEADER + NODE_H + 2 * PAD);
    cursorX = boxes.get(vpc.id)!.x + boxes.get(vpc.id)!.w + 80;
  }
  // Regional and global resources outside any VPC: a labelled row below the networks, which keeps the diagram
  // close to the canvas aspect ratio.
  const outside = topLevel.filter((r) => r.kind !== "aws.vpc");
  const networksBottom = Math.max(0, ...[...boxes.values()].map((b) => b.y + b.h));
  const outsideCols = Math.max(3, Math.ceil(Math.sqrt(outside.length)));
  outside.forEach((r, i) =>
    place(
      r,
      (i % outsideCols) * (NODE_W + GAP),
      networksBottom + 48 + Math.floor(i / outsideCols) * (NODE_H + GAP),
    ),
  );
  // Orphans whose parent no longer exists are placed below everything rather than dropped.
  const orphanY = Math.max(0, ...[...boxes.values()].map((b) => b.y + b.h)) + 60;
  active.filter((r) => !boxes.has(r.id)).forEach((r, i) => place(r, i * (NODE_W + GAP), orphanY));
  // AZ bands wrap their subnets.
  for (const [id, z] of azs) {
    const bs = z.subnets.map((s) => boxes.get(s)!).filter(Boolean);
    if (!bs.length) continue;
    const x = Math.min(...bs.map((b) => b.x)) - PAD;
    const y = Math.min(...bs.map((b) => b.y)) - HEADER;
    const right = Math.max(...bs.map((b) => b.x + b.w)) + PAD;
    const bottom = Math.max(...bs.map((b) => b.y + b.h)) + PAD;
    boxes.set(id, { x, y, w: right - x, h: bottom - y });
  }
  // Re-fit VPCs so AZ bands and moved children stay inside.
  for (const vpc of topLevel.filter((r) => r.kind === "aws.vpc")) {
    const b = boxes.get(vpc.id)!;
    let right = b.x + b.w;
    let bottom = b.y + b.h;
    for (const [id, z] of azs)
      if (z.vpcId === vpc.id) {
        const zb = boxes.get(id)!;
        right = Math.max(right, zb.x + zb.w + PAD);
        bottom = Math.max(bottom, zb.y + zb.h + PAD);
      }
    boxes.set(vpc.id, { ...b, w: right - b.x, h: bottom - b.y });
  }
  return { boxes, azs };
}

function severityFor(id: string, findings: Finding[]): Severity {
  const mine = findings.filter((f) => f.resourceIds.includes(id) && f.blocking);
  if (!mine.length) return null;
  return mine.every((f) => f.requiresApproval) ? "review" : "blocking";
}

export function irToFlow(
  ir: ArchitectureIR,
  opts: { findings?: Finding[]; showNetwork?: boolean; focus?: string | null } = {},
): { nodes: CanvasNode[]; edges: CanvasEdge[]; boxes: Map<string, Box> } {
  const findings = opts.findings ?? [];
  const { boxes, azs } = computeBoxes(ir);
  const active = ir.resources.filter((r) => r.provenance.state !== "rejected");
  const ids = new Set(active.map((r) => r.id));
  const rels = ir.relationships.filter(
    (r) => r.provenance.state !== "rejected" && ids.has(r.from) && ids.has(r.to),
  );
  const related = new Set<string>();
  if (opts.focus)
    for (const r of rels) if (r.from === opts.focus || r.to === opts.focus) related.add(r.from).add(r.to);
  const dim = (id: string) => Boolean(opts.focus) && id !== opts.focus && !related.has(id);

  // React Flow parent of each node: subnets sit in their AZ band (when known), everything else in its IR parent.
  const rfParent = new Map<string, string | undefined>();
  for (const r of active) {
    if (r.kind === "aws.subnet" && r.parentId && azOf(r) && azs.has(azNodeId(r.parentId, azOf(r)!)))
      rfParent.set(r.id, azNodeId(r.parentId, azOf(r)!));
    else rfParent.set(r.id, r.parentId && ids.has(r.parentId) ? r.parentId : undefined);
  }
  for (const [id, z] of azs) rfParent.set(id, z.vpcId);
  const depth = (id: string): number => {
    let d = 0;
    for (let cur = rfParent.get(id); cur && d < 50; cur = rfParent.get(cur)) d++;
    return d;
  };
  const rel = (id: string) => {
    const b = boxes.get(id)!;
    const p = rfParent.get(id);
    if (!p) return { x: b.x, y: b.y };
    const pb = boxes.get(p)!;
    return { x: b.x - pb.x, y: b.y - pb.y };
  };

  const nodes: CanvasNode[] = [];
  for (const [id, z] of azs)
    nodes.push({
      id,
      type: "group",
      position: rel(id),
      parentId: z.vpcId,
      data: {
        kind: "az",
        label: z.az,
        detail: "Availability Zone",
        severity: null,
        dimmed: Boolean(opts.focus),
      },
      style: { width: boxes.get(id)!.w, height: boxes.get(id)!.h, pointerEvents: "none" },
      draggable: false,
      selectable: false,
      connectable: false,
      zIndex: 1,
    });
  for (const r of active) {
    const b = boxes.get(r.id)!;
    const p = rfParent.get(r.id);
    if (isContainer(r)) {
      const cidr = r.properties.cidr_block?.value;
      const tier = r.properties.tier?.value as string | undefined;
      nodes.push({
        id: r.id,
        type: "group",
        position: rel(r.id),
        ...(p ? { parentId: p } : {}),
        data: {
          kind: r.kind === "aws.vpc" ? "vpc" : "subnet",
          label: r.name,
          detail: [r.kind === "aws.vpc" ? "VPC" : `${tier ?? "subnet"}`, cidr].filter(Boolean).join(" · "),
          tier,
          resource: r,
          severity: severityFor(r.id, findings),
          dimmed: dim(r.id),
        },
        // Containers are click-through except their header (see .atlas-group-header) so edges and the pane
        // underneath stay reachable.
        style: { width: b.w, height: b.h, pointerEvents: "none" },
        zIndex: r.kind === "aws.vpc" ? 0 : 2,
      });
    } else {
      nodes.push({
        id: r.id,
        type: "resource",
        position: rel(r.id),
        ...(p ? { parentId: p } : {}),
        data: {
          kind: "resource",
          resource: r,
          label: r.name,
          typeLabel: CATALOG[r.kind].label,
          severity: severityFor(r.id, findings),
          findingCount: findings.filter((f) => f.resourceIds.includes(r.id) && f.severity !== "info").length,
          dimmed: dim(r.id),
        },
        style: { width: NODE_W, height: NODE_H },
        zIndex: 10, // above any container, even when drawn over a subnet it does not belong to
      });
    }
  }
  nodes.sort((a, b) => depth(a.id) - depth(b.id));

  const edges: CanvasEdge[] = rels
    .map((r) => ({ r, network: isNetworkWiring(ir, r) }))
    .filter(({ r, network }) => !network || opts.showNetwork || r.from === opts.focus || r.to === opts.focus)
    .map(({ r, network }) => ({
      id: r.id,
      source: r.from,
      target: r.to,
      label: r.type.replace(/_/g, " ") + (r.port?.value ? ` :${r.port.value}` : ""),
      data: { type: r.type, state: r.provenance.state, network },
    }));
  return { nodes, edges, boxes };
}

/** The smallest IR container (VPC or subnet) whose box contains the point. */
export function containerAt(
  ir: ArchitectureIR,
  boxes: Map<string, Box>,
  point: { x: number; y: number },
  except?: string,
): Resource | undefined {
  return ir.resources
    .filter((r) => isContainer(r) && r.id !== except && r.provenance.state !== "rejected")
    .filter((r) => {
      const b = boxes.get(r.id);
      return b && point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h;
    })
    .sort((a, b) => boxes.get(a.id)!.w * boxes.get(a.id)!.h - boxes.get(b.id)!.w * boxes.get(b.id)!.h)[0];
}

/** Every resource inside a container (recursively), for moving a group as a whole. */
export function descendants(ir: ArchitectureIR, id: string): string[] {
  const out: string[] = [];
  const walk = (pid: string) => {
    for (const r of ir.resources)
      if (r.parentId === pid) {
        out.push(r.id);
        walk(r.id);
      }
  };
  walk(id);
  return out;
}
