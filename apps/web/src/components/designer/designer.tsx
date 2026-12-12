"use client";

import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  NodeChangeset,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
} from "@xyflow/react";
import {
  Check,
  Download,
  History as HistoryIcon,
  LoaderCircle,
  PencilLine,
  Plus,
  Redo2,
  Save,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import {
  allowedRelationshipTypes,
  CATALOG,
  LAYER_OF,
  RESOURCE_KINDS,
  type ArchitectureDiff,
  type ArchitectureEdit,
  type ArchitectureIR,
  type DrawioImportSummary,
  type RelationshipType,
  type ResourceKind,
} from "@atlas/domain";
import { StatusBadge, StatusIcon, type Status } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, Mono } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import {
  ApiError,
  architectureApi,
  type ArchitectureOverview,
  type VersionDetail,
  type VersionStatus,
} from "../architecture/api";
import { createDraft, push, redo, undo, view, type Draft } from "./draft";
import { exportDiagram } from "./export";
import { AwsIcon } from "./icons";
import { FindingsExplorer } from "../findings/findings-explorer";
import { Annotations, EdgeInspector, ResourceInspector } from "./inspector";
import { containerAt, descendants, irToFlow, NODE_H, NODE_W } from "./layout";
import { NODE_TYPES } from "./nodes";

const VERSION_STATUS: Record<VersionStatus, { status: Status; label: string }> = {
  proposed: { status: "idle", label: "proposed" },
  selected: { status: "warning", label: "selected" },
  rejected: { status: "danger", label: "rejected" },
  draft: { status: "warning", label: "draft" },
  approved: { status: "success", label: "approved" },
  superseded: { status: "idle", label: "superseded" },
};
const SOURCE: Record<string, string> = {
  ai_alternative: "generated",
  user_edit: "edit",
  restore: "restored",
  combined: "combined",
  import: "imported",
};
const message = (e: unknown, fallback: string) =>
  e instanceof ApiError ? e.message : e instanceof Error ? e.message : fallback;
const LAYERS: { id: "network" | "compute" | "data"; label: string }[] = [
  { id: "network", label: "Network" },
  { id: "compute", label: "Compute" },
  { id: "data", label: "Data" },
];

type Props = { org: string; project: string; canEdit: boolean };

export function Designer(props: Props) {
  return (
    <ReactFlowProvider>
      <DesignerInner {...props} />
    </ReactFlowProvider>
  );
}

function DesignerInner({ org, project, canEdit }: Props) {
  const api = useRef(architectureApi(org, project)).current;
  const params = useSearchParams();
  const requested = params.get("v") ? Number(params.get("v")) : null;
  const requestedFocus = params.get("focus");
  const flow = useReactFlow();
  const canvasRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [overview, setOverview] = useState<ArchitectureOverview | null>(null);
  const [detail, setDetail] = useState<VersionDetail | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "danger" | "success" | "neutral"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [selection, setSelection] = useState<{ type: "resource" | "edge"; id: string } | null>(null);
  const [showNetwork, setShowNetwork] = useState(false);
  const [side, setSide] = useState<"inspect" | "history">("inspect");
  const [pendingConnection, setPendingConnection] = useState<{
    from: string;
    to: string;
    types: RelationshipType[];
  } | null>(null);
  const [imported, setImported] = useState<DrawioImportSummary | null>(null);
  const [diff, setDiff] = useState<{ from: number; to: number; diff: ArchitectureDiff } | null>(null);

  const load = useCallback(
    async (v?: number | null) => {
      try {
        const o = await api.overview();
        setOverview(o);
        const target = v ?? o.working?.version ?? o.versions[0]?.version ?? null;
        if (target === null) {
          setDetail(null);
          setDraft(null);
        } else {
          const d = await api.version(target);
          setDetail(d);
          setDraft(createDraft(d.version, d.ir, d.validationContext));
        }
        setLoadError(null);
      } catch (e) {
        setLoadError(message(e, "Could not load the design."));
      }
    },
    [api],
  );

  // The open version lives in the URL (?v=) so reloads and shared links reopen it. Updating it with the
  // History API keeps Next's search params in sync without re-rendering the server page.
  const loaded = useRef<number | null | undefined>(undefined);
  const showVersion = useCallback((n: number) => {
    loaded.current = n;
    window.history.replaceState(null, "", `?v=${n}`);
  }, []);
  useEffect(() => {
    if (requested !== null && loaded.current === requested) return;
    loaded.current = requested;
    void load(requested);
  }, [load, requested]);

  const v = useMemo(() => (draft ? view(draft) : null), [draft]);
  const editable =
    canEdit && Boolean(overview && !overview.project.archived) && detail?.status !== "rejected";
  const latest = overview?.versions[0]?.version;

  // Leaving with unsaved canvas changes asks first.
  useEffect(() => {
    if (!v?.dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [v?.dirty]);

  const focus = selection?.type === "resource" ? selection.id : null;
  const derived = useMemo(
    () => (v ? irToFlow(v.ir, { findings: v.findings, showNetwork, focus }) : null),
    [v, showNetwork, focus],
  );
  const [nodes, setNodes] = useState<Node[]>([]);
  // The latest selection, read (not subscribed to) when the diagram is rebuilt.
  const selectedId = selection?.type === "resource" ? selection.id : null;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  useEffect(() => {
    if (!derived) return;
    setNodes(derived.nodes.map((n) => ({ ...n, selected: selectedIdRef.current === n.id }) as Node));
  }, [derived]);
  // Selecting only touches the two nodes whose flag changes; every other node keeps its identity so the
  // memoised node components skip rendering.
  useEffect(() => {
    setNodes((ns) =>
      ns.some((n) => Boolean(n.selected) !== (n.id === selectedId))
        ? ns.map((n) =>
            Boolean(n.selected) === (n.id === selectedId) ? n : { ...n, selected: n.id === selectedId },
          )
        : ns,
    );
  }, [selectedId]);
  // Frame the whole diagram once per opened version, after React Flow has measured the new nodes.
  // `framing` guards against fitting twice; `framed` is set only once the fit has been applied, so a focus
  // request (?focus=) is never overwritten by a fit that lands after it.
  const framing = useRef<number | null>(null);
  const framed = useRef<number | null>(null);
  useEffect(() => {
    if (!detail || !nodes.length || framing.current === detail.version) return;
    let cancelled = false;
    let tries = 0;
    const version = detail.version;
    const frame = () => {
      if (cancelled) return;
      const current = flow.getNodes();
      const measured = current.length > 0 && current.every((n) => n.measured?.width);
      if (!measured && tries++ < 30) return void requestAnimationFrame(frame);
      framing.current = version;
      void flow.fitView({ padding: 0.1 }).then(() => {
        framed.current = version;
      });
    };
    requestAnimationFrame(frame);
    return () => {
      cancelled = true;
    };
  }, [detail, nodes.length, flow]);
  /** Selects a resource and brings it into view (finding → canvas navigation). */
  const focusResource = useCallback(
    (id: string) => {
      setSelection({ type: "resource", id });
      setSide("inspect");
      const n = flow.getInternalNode(id);
      if (!n) return;
      const w = n.measured?.width ?? 180;
      const h = n.measured?.height ?? 52;
      void flow.setCenter(n.internals.positionAbsolute.x + w / 2, n.internals.positionAbsolute.y + h / 2, {
        zoom: 1.1,
        duration: 300,
      });
    },
    [flow],
  );
  // ?focus=<resource> from the findings page: select it once the diagram has been measured and framed. Retries
  // briefly instead of depending on a re-render, and records success only after the resource was focused.
  const focused = useRef<string | null>(null);
  const version = detail?.version ?? null;
  useEffect(() => {
    if (!requestedFocus || version === null) return;
    const key = `${version}:${requestedFocus}`;
    if (focused.current === key) return;
    let tries = 0;
    const t = setInterval(() => {
      tries += 1;
      const ready = framed.current === version && flow.getInternalNode(requestedFocus)?.measured?.width;
      if (ready) {
        focused.current = key;
        focusResource(requestedFocus);
      }
      if (ready || tries > 50) clearInterval(t);
    }, 100);
    return () => clearInterval(t);
  }, [requestedFocus, version, flow, focusResource]);
  const edges: Edge[] = useMemo(
    () =>
      (derived?.edges ?? []).map((e) => {
        const active =
          selection?.type === "edge"
            ? selection.id === e.id
            : focus
              ? e.source === focus || e.target === focus
              : false;
        const pending = e.data.state === "inferred" || e.data.state === "proposed";
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          label: active ? e.label : undefined,
          selected: selection?.type === "edge" && selection.id === e.id,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 14,
            height: 14,
            color: active ? "var(--atlas-text-2)" : "var(--atlas-edge)",
          },
          style: {
            stroke: active ? "var(--atlas-text-2)" : "var(--atlas-edge)",
            strokeWidth: active ? 1.5 : 1,
            strokeDasharray: pending ? "4 3" : undefined,
            opacity: focus && !active ? 0.25 : 1,
          },
          labelStyle: { fill: "var(--atlas-text-2)", fontFamily: "var(--font-mono)", fontSize: 11 },
          labelBgStyle: { fill: "var(--atlas-surface)" },
          // Edges stay below the node layer so they never cover a connection handle; container fills are
          // translucent and click-through, so edges inside a VPC remain visible and selectable.
          interactionWidth: 10,
          ariaLabel: `${e.data.type.replace(/_/g, " ")} from ${e.source} to ${e.target}`,
        } satisfies Edge;
      }),
    [derived, selection, focus],
  );

  const edit = useCallback(
    (label: string, edits: ArchitectureEdit[]) => {
      if (!draft || !editable) return false;
      const res = push(draft, label, edits);
      if (res.error) {
        setNotice({ tone: "danger", text: res.error });
        if (derived) setNodes(derived.nodes as Node[]); // snap back
        return false;
      }
      setDraft(res.draft);
      setNotice(null);
      return true;
    },
    [draft, editable, derived],
  );

  // ── canvas interactions ────────────────────────────────────────────────
  const onNodesChange = useCallback((changes: NodeChangeset<Node>) => {
    // Copy the changes: the changeset object is reused by React Flow after this handler returns.
    const list = changes.toArray();
    setNodes((ns) => new NodeChangeset<Node>(list).applyTo(ns));
  }, []);

  const onNodeDragStop = useCallback(
    (_: unknown, node: Node) => {
      if (!v || !derived) return;
      const abs = flow.getInternalNode(node.id)?.internals.positionAbsolute;
      const before = derived.boxes.get(node.id);
      const r = v.ir.resources.find((x) => x.id === node.id);
      if (!abs || !before || !r) return;
      const dx = Math.round(abs.x - before.x);
      const dy = Math.round(abs.y - before.y);
      if (!dx && !dy) return;
      const spec = CATALOG[r.kind];
      const box = { x: abs.x, y: abs.y, w: before.w, h: before.h };
      const center = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
      const inner = new Set([r.id, ...descendants(v.ir, r.id)]);
      const allowedTarget = v.ir.resources
        .filter(
          (c) =>
            (c.kind === "aws.vpc" || c.kind === "aws.subnet") &&
            !inner.has(c.id) &&
            spec.parents.includes(c.kind),
        )
        .filter((c) => {
          const b = derived.boxes.get(c.id)!;
          return center.x >= b.x && center.x <= b.x + b.w && center.y >= b.y && center.y <= b.y + b.h;
        })
        .sort(
          (a, b) =>
            derived.boxes.get(a.id)!.w * derived.boxes.get(a.id)!.h -
            derived.boxes.get(b.id)!.w * derived.boxes.get(b.id)!.h,
        )[0];
      const edits: ArchitectureEdit[] = [];
      if (allowedTarget && allowedTarget.id !== r.parentId)
        edits.push({ op: "set_parent", resourceId: r.id, parentId: allowedTarget.id });
      else if (!allowedTarget && r.parentId) {
        if (spec.parentRequired) {
          setNotice({
            tone: "danger",
            text: `${spec.label} must stay inside a ${spec.parents.map((k) => CATALOG[k].label).join(" or ")}.`,
          });
          setNodes(derived.nodes as Node[]);
          return;
        }
        edits.push({ op: "set_parent", resourceId: r.id, parentId: null });
      }
      for (const id of inner) {
        const b = derived.boxes.get(id);
        if (b) edits.push({ op: "move", resourceId: id, x: Math.round(b.x + dx), y: Math.round(b.y + dy) });
      }
      edit(edits.some((e) => e.op === "set_parent") ? `Move ${r.name} into place` : `Move ${r.name}`, edits);
    },
    [v, derived, flow, edit],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      if (!v || !c.source || !c.target) return;
      const from = v.ir.resources.find((r) => r.id === c.source);
      const to = v.ir.resources.find((r) => r.id === c.target);
      if (!from || !to || from.id === to.id) return;
      const types = allowedRelationshipTypes(from.kind, to.kind);
      if (!types.length) {
        setNotice({
          tone: "danger",
          text: `${CATALOG[from.kind].label} → ${CATALOG[to.kind].label} is not a valid connection in the catalog.`,
        });
        return;
      }
      const meaningful = types.filter((t) => t !== "depends_on");
      if (meaningful.length === 1)
        edit(`Connect ${from.name} → ${to.name}`, [
          { op: "add_relationship", type: meaningful[0]!, from: from.id, to: to.id },
        ]);
      else setPendingConnection({ from: from.id, to: to.id, types });
    },
    [v, edit],
  );

  const addResource = useCallback(
    (kind: ResourceKind, at?: { x: number; y: number }) => {
      if (!v || !derived) return;
      const spec = CATALOG[kind];
      let parentId: string | undefined;
      let pos = at;
      if (at) {
        const center = { x: at.x + NODE_W / 2, y: at.y + NODE_H / 2 };
        let c = containerAt(v.ir, derived.boxes, center);
        while (c && !spec.parents.includes(c.kind))
          c = c.parentId ? v.ir.resources.find((x) => x.id === c!.parentId) : undefined;
        parentId = c?.id;
      } else {
        const p = v.ir.resources.find((x) => spec.parents.includes(x.kind));
        parentId = spec.parentRequired || kind === "aws.subnet" ? p?.id : undefined;
        const right = Math.max(0, ...[...derived.boxes.values()].map((b) => b.x + b.w));
        const count = v.ir.resources.filter((x) => !x.parentId).length;
        pos = parentId
          ? (() => {
              const b = derived.boxes.get(parentId!)!;
              return { x: b.x + 14, y: b.y + b.h + 10 };
            })()
          : { x: right + 60, y: 40 + count * (NODE_H + 14) };
      }
      if (spec.parentRequired && !parentId) {
        setNotice({
          tone: "danger",
          text: `Place a ${spec.label} inside a ${spec.parents.map((k) => CATALOG[k].label).join(" or ")}${at ? "" : "; add one first"}.`,
        });
        return;
      }
      const base = kind.replace("aws.", "");
      let n = 1;
      while (v.ir.resources.some((r) => r.id === `${base}_${n}`)) n++;
      const id = `${base}_${n}`;
      if (
        edit(`Add ${spec.label}`, [
          {
            op: "add_resource",
            resource: {
              id,
              kind,
              name: `${spec.label} ${n}`,
              ...(parentId ? { parentId } : {}),
              layout: { x: Math.round(pos!.x), y: Math.round(pos!.y) },
            },
          },
        ])
      )
        setSelection({ type: "resource", id });
    },
    [v, derived, edit],
  );

  const onDrop = useCallback(
    (e: DragEvent) => {
      e.preventDefault();
      const kind = e.dataTransfer.getData("application/atlas-kind") as ResourceKind;
      if (!RESOURCE_KINDS.includes(kind)) return;
      const p = flow.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addResource(kind, { x: p.x - NODE_W / 2, y: p.y - NODE_H / 2 });
    },
    [flow, addResource],
  );

  // ── commands ───────────────────────────────────────────────────────────
  async function save() {
    if (!draft || !v?.dirty) return;
    setBusy("save");
    try {
      const res = await api.edit(draft.baseVersion, v.edits, "Canvas changes");
      showVersion(res.version);
      await load(res.version);
      setNotice({ tone: "success", text: `Saved as v${res.version}. v${draft.baseVersion} is unchanged.` });
    } catch (e) {
      setNotice({ tone: "danger", text: message(e, "Could not save.") });
    } finally {
      setBusy(null);
    }
  }

  async function openVersion(n: number) {
    if (v?.dirty && !window.confirm("Discard your unsaved changes?")) return;
    setSelection(null);
    setDiff(null);
    showVersion(n);
    await load(n);
  }

  async function run(key: string, fn: () => Promise<number | void>, ok: (n: number | void) => string) {
    setBusy(key);
    try {
      const n = await fn();
      if (typeof n === "number") {
        showVersion(n);
        await load(n);
      } else await load(detail?.version);
      setNotice({ tone: "success", text: ok(n) });
    } catch (e) {
      setNotice({ tone: "danger", text: message(e, "That didn’t work.") });
    } finally {
      setBusy(null);
    }
  }

  async function onImportFile(file: File) {
    if (v?.dirty && !window.confirm("Discard your unsaved changes and import?")) return;
    setBusy("import");
    try {
      const xml = await file.text();
      const res = await api.importDrawio(file.name, xml);
      setImported(res.summary);
      showVersion(res.version);
      await load(res.version);
    } catch (e) {
      setNotice({ tone: "danger", text: message(e, "Import failed.") });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function doExport(format: "png" | "svg") {
    if (!canvasRef.current || !detail) return;
    setBusy(`export-${format}`);
    try {
      await exportDiagram(
        format,
        flow.getNodes(),
        canvasRef.current,
        `${project}-v${detail.version}${v?.dirty ? "-unsaved" : ""}`,
      );
    } catch (e) {
      setNotice({ tone: "danger", text: message(e, "Export failed.") });
    } finally {
      setBusy(null);
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "z" && !typing) {
      e.preventDefault();
      if (draft) setDraft(e.shiftKey ? redo(draft) : undo(draft));
    } else if (mod && e.key.toLowerCase() === "y" && !typing) {
      e.preventDefault();
      if (draft) setDraft(redo(draft));
    } else if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void save();
    } else if ((e.key === "Delete" || e.key === "Backspace") && !typing && selection && editable && v) {
      e.preventDefault();
      if (selection.type === "resource") {
        const r = v.ir.resources.find((x) => x.id === selection.id);
        if (r && edit(`Delete ${r.name}`, [{ op: "remove_resource", resourceId: r.id }])) setSelection(null);
      } else if (edit("Remove connection", [{ op: "remove_relationship", relationshipId: selection.id }]))
        setSelection(null);
    } else if (e.key === "Escape") setSelection(null);
  }

  // ── states ─────────────────────────────────────────────────────────────
  if (loadError) {
    return (
      <Alert
        tone="danger"
        title="The designer is unavailable"
        action={
          <Button size="sm" onClick={() => void load(requested)}>
            Retry
          </Button>
        }
      >
        {loadError}
      </Alert>
    );
  }
  if (!overview) {
    return (
      <div
        className="border-line text-fg-muted flex h-[60vh] items-center justify-center gap-2 rounded-lg border text-[13px]"
        aria-busy="true"
      >
        <LoaderCircle size={16} className="animate-spin" aria-hidden /> Loading the designer…
      </div>
    );
  }
  const importInput = (
    <input
      ref={fileRef}
      type="file"
      accept=".drawio,.xml,application/xml,text/xml"
      className="sr-only"
      aria-label="Import a draw.io file"
      data-testid="drawio-input"
      onChange={(e) => e.target.files?.[0] && void onImportFile(e.target.files[0])}
    />
  );
  if (!detail || !v || !draft) {
    return (
      <>
        {importInput}
        <EmptyState
          icon={<Upload />}
          title="Nothing to design yet"
          description="Select an architecture alternative first, or import an existing draw.io diagram."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link
                href={`/w/${org}/projects/${project}/architecture`}
                className="text-fg self-center text-[13px] underline underline-offset-4"
              >
                Go to alternatives
              </Link>
              {canEdit ? (
                <Button onClick={() => fileRef.current?.click()} disabled={busy === "import"}>
                  {busy === "import" ? (
                    <LoaderCircle className="animate-spin" aria-hidden />
                  ) : (
                    <Upload aria-hidden />
                  )}{" "}
                  Import draw.io
                </Button>
              ) : null}
            </div>
          }
        />
        {notice ? (
          <Alert tone={notice.tone} className="mt-4">
            {notice.text}
          </Alert>
        ) : null}
      </>
    );
  }

  const st = VERSION_STATUS[detail.status];
  const selectedResource =
    selection?.type === "resource" ? v.ir.resources.find((r) => r.id === selection.id) : undefined;
  const selectedEdge =
    selection?.type === "edge" ? v.ir.relationships.find((r) => r.id === selection.id) : undefined;
  const blocking = v.findings.filter((f) => f.blocking);
  const pendingReview = v.ir.resources.reduce(
    (n, r) =>
      n +
      Object.values(r.properties).filter(
        (t) =>
          (t.provenance.state === "proposed" || t.provenance.state === "inferred") && t.value !== undefined,
      ).length +
      (r.provenance.state === "inferred" || r.provenance.state === "proposed" ? 1 : 0),
    0,
  );
  const canApprove = editable && !v.dirty && v.generatable && detail.status !== "approved";

  return (
    <div className="space-y-3" onKeyDown={onKeyDown}>
      {importInput}
      {/* Version header */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          {detail.label} <Mono>v{detail.version}</Mono>
        </h2>
        <StatusBadge status={st.status}>{st.label}</StatusBadge>
        <span className="text-fg-muted text-xs">
          {SOURCE[detail.source] ?? detail.source}
          {detail.parentVersion ? ` from v${detail.parentVersion}` : ""}
          {latest && latest !== detail.version ? ` – newer: v${latest}` : ""}
        </span>
        {v.dirty ? (
          <span className="text-fg-2 flex items-center gap-1.5 text-xs" role="status">
            <StatusIcon status="warning" icon={PencilLine} size={13} /> Unsaved changes (local)
          </span>
        ) : null}
      </div>
      {detail.storedFindingsStale && !v.dirty ? (
        <Alert tone="warning" title="Findings changed since this version was saved">
          Rules, rule settings or requirements changed; the findings shown are the current result.
        </Alert>
      ) : null}
      {overview.approval?.stale ? (
        <Alert tone="warning" title={`Approval of v${overview.approval.version} is out of date`}>
          {overview.approval.reasons.join(" ")}
        </Alert>
      ) : null}
      {notice ? (
        <Alert
          tone={notice.tone}
          action={
            <Button size="sm" variant="ghost" aria-label="Dismiss" onClick={() => setNotice(null)}>
              <X aria-hidden />
            </Button>
          }
        >
          {notice.text}
        </Alert>
      ) : null}
      {imported ? <ImportSummary summary={imported} onClose={() => setImported(null)} /> : null}

      {/* Toolbar */}
      <div
        role="toolbar"
        aria-label="Designer"
        className="border-line bg-surface flex flex-wrap items-center gap-1 rounded-lg border p-1"
      >
        {editable ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={!v.canUndo}
              onClick={() => setDraft(undo(draft))}
              title={v.undoLabel ? `Undo: ${v.undoLabel} (Ctrl+Z)` : "Undo"}
              aria-label="Undo"
            >
              <Undo2 aria-hidden />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!v.canRedo}
              onClick={() => setDraft(redo(draft))}
              title={v.redoLabel ? `Redo: ${v.redoLabel} (Ctrl+Shift+Z)` : "Redo"}
              aria-label="Redo"
            >
              <Redo2 aria-hidden />
            </Button>
            <Button
              size="sm"
              variant={v.dirty ? "primary" : "ghost"}
              disabled={!v.dirty || busy !== null}
              onClick={() => void save()}
              title="Save as a new version (Ctrl+S)"
            >
              {busy === "save" ? <LoaderCircle className="animate-spin" aria-hidden /> : <Save aria-hidden />}{" "}
              Save
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!v.dirty}
              onClick={() => setDraft(createDraft(detail.version, detail.ir, detail.validationContext))}
            >
              Discard
            </Button>
            <span className="bg-line mx-1 h-5 w-px" aria-hidden />
          </>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={showNetwork}
          onClick={() => setShowNetwork((s) => !s)}
          className={cn(showNetwork && "bg-elevated text-fg")}
        >
          Network wiring
        </Button>
        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void doExport("png")}>
          <Download aria-hidden /> PNG
        </Button>
        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => void doExport("svg")}>
          <Download aria-hidden /> SVG
        </Button>
        {editable ? (
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => fileRef.current?.click()}>
            {busy === "import" ? (
              <LoaderCircle className="animate-spin" aria-hidden />
            ) : (
              <Upload aria-hidden />
            )}{" "}
            Import draw.io
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          aria-pressed={side === "history"}
          onClick={() => setSide((s) => (s === "history" ? "inspect" : "history"))}
          className={cn(side === "history" && "bg-elevated text-fg")}
        >
          <HistoryIcon aria-hidden /> History
        </Button>
        <span className="ml-auto" />
        <span className="text-fg-muted px-2 text-xs">
          {blocking.length ? `${blocking.length} blocking` : "No blocking findings"}
        </span>
        {editable && detail.status !== "approved" ? (
          <Button
            size="sm"
            variant={v.dirty ? "secondary" : "primary"}
            disabled={!canApprove || busy !== null}
            title={
              v.dirty
                ? "Save first"
                : v.generatable
                  ? "Approve this version for Terraform"
                  : "Resolve the blocking findings first"
            }
            onClick={() =>
              void run(
                "approve",
                async () => void (await api.approve(detail.version)),
                () =>
                  `v${detail.version} approved for Terraform generation. Generate it in the Terraform tab; nothing is validated or planned yet.`,
              )
            }
          >
            <Check aria-hidden /> Approve
          </Button>
        ) : null}
      </div>

      <div className="grid gap-3 lg:grid-cols-[176px_minmax(0,1fr)_320px]">
        {/* Palette */}
        {editable ? (
          <aside
            aria-label="AWS resource palette"
            className="border-line relative order-3 rounded-lg border p-2 lg:order-1 lg:max-h-[72vh] lg:overflow-y-auto"
          >
            {LAYERS.map((layer) => (
              <div key={layer.id} className="mb-2">
                <p className="text-fg-muted px-1.5 pt-1 pb-1 text-[11px] font-medium">{layer.label}</p>
                <ul className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:grid-cols-1">
                  {RESOURCE_KINDS.filter((k) => LAYER_OF[k] === layer.id).map((k) => {
                    return (
                      <li key={k}>
                        <button
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData("application/atlas-kind", k);
                            e.dataTransfer.effectAllowed = "copy";
                          }}
                          onClick={() => addResource(k)}
                          className="text-fg-2 hover:bg-elevated hover:text-fg focus-visible:border-fg flex w-full cursor-grab items-center gap-2 rounded border border-transparent px-1.5 py-1.5 text-left text-xs outline-none"
                          title={`Drag onto the canvas, or click to add a ${CATALOG[k].label}`}
                          aria-label={`Add ${CATALOG[k].label}`}
                        >
                          <AwsIcon kind={k} size={18} />
                          <span className="truncate">{CATALOG[k].label}</span>
                          <Plus size={12} className="text-fg-muted ml-auto shrink-0 lg:hidden" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </aside>
        ) : null}

        {/* Canvas */}
        <div
          ref={canvasRef}
          className={cn(
            "atlas-canvas border-line relative order-1 h-[62vh] min-h-[420px] overflow-hidden rounded-lg border lg:order-2 lg:h-[72vh]",
            !editable && "lg:col-span-2",
          )}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
          }}
          onDrop={onDrop}
          data-testid="canvas"
        >
          <ReactFlow
            // Remount per version: a different version is a different diagram.
            key={detail.version}
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onNodeClick={(_, n) => !n.id.startsWith("az:") && setSelection({ type: "resource", id: n.id })}
            onEdgeClick={(_, e) => setSelection({ type: "edge", id: e.id })}
            onPaneClick={() => setSelection(null)}
            nodesDraggable={editable}
            nodesConnectable={editable}
            elementsSelectable
            deleteKeyCode={null}
            zIndexMode="manual"
            minZoom={0.15}
            maxZoom={2}
            proOptions={{ hideAttribution: false }}
          >
            <Background
              variant={BackgroundVariant.Lines}
              gap={32}
              lineWidth={1}
              color="var(--atlas-grid-line)"
            />
            <Controls showInteractive={false} position="bottom-left" />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              maskColor="color-mix(in srgb, var(--atlas-bg) 70%, transparent)"
              nodeColor="var(--atlas-border)"
              nodeStrokeColor="var(--atlas-border-strong)"
              bgColor="var(--atlas-sidebar)"
              className="max-sm:!hidden"
            />
            {pendingConnection ? (
              <Panel position="top-center">
                <div
                  className="border-line bg-elevated shadow-overlay flex flex-wrap items-center gap-1.5 rounded-lg border p-2 text-xs"
                  role="dialog"
                  aria-label="Choose connection type"
                >
                  <span className="text-fg-2 px-1">Connection type:</span>
                  {pendingConnection.types.map((t) => (
                    <Button
                      key={t}
                      size="sm"
                      onClick={() => {
                        edit("Connect", [
                          {
                            op: "add_relationship",
                            type: t,
                            from: pendingConnection.from,
                            to: pendingConnection.to,
                          },
                        ]);
                        setPendingConnection(null);
                      }}
                    >
                      {t.replace(/_/g, " ")}
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Cancel"
                    onClick={() => setPendingConnection(null)}
                  >
                    <X aria-hidden />
                  </Button>
                </div>
              </Panel>
            ) : null}
          </ReactFlow>
        </div>

        {/* Inspector / history */}
        <aside
          aria-label={side === "history" ? "Version history" : "Inspector"}
          className="border-line relative order-2 rounded-lg border p-3 lg:order-3 lg:max-h-[72vh] lg:overflow-y-auto"
        >
          {side === "history" ? (
            <VersionHistoryPanel
              overview={overview}
              current={detail.version}
              editable={editable}
              busy={busy}
              diff={diff}
              onOpen={(n) => void openVersion(n)}
              onRestore={(n) =>
                void run(
                  "restore",
                  async () => (await api.restore(n, "Restored from history")).version,
                  (n2) => `Restored v${n}'s content as v${n2}. History is unchanged.`,
                )
              }
              onCompare={async (n) => {
                try {
                  setDiff(await api.compare(n, detail.version));
                } catch (e) {
                  setNotice({ tone: "danger", text: message(e, "Could not compare.") });
                }
              }}
            />
          ) : selectedResource ? (
            <ResourceInspector
              ir={v.ir}
              r={selectedResource}
              findings={v.findings}
              editable={editable}
              onEdit={edit}
              onSelect={(id) => setSelection({ type: "resource", id })}
            />
          ) : selectedEdge ? (
            <EdgeInspector ir={v.ir} rel={selectedEdge} editable={editable} onEdit={edit} />
          ) : (
            <div className="space-y-5">
              <div className="space-y-1">
                <h3 className="text-[13px] font-medium">Architecture</h3>
                <p className="text-fg-muted text-xs">
                  {v.ir.resources.length} resources – {v.ir.relationships.length} connections – region{" "}
                  <Mono>{v.ir.provider.region.value ?? "unknown"}</Mono>
                </p>
                <p className="text-fg-muted text-xs">
                  Select a resource or connection to inspect it. Changes stay local until you save.
                </p>
              </div>
              {editable && pendingReview > 0 ? (
                <Button
                  size="sm"
                  className="w-full"
                  onClick={() => edit("Approve all proposed", [{ op: "approve_all_proposed" }])}
                >
                  <Check aria-hidden /> Approve {pendingReview} proposed or imported item
                  {pendingReview === 1 ? "" : "s"}
                </Button>
              ) : null}
              <div className="space-y-1.5">
                <h4 className="text-fg-muted flex items-center gap-2 text-xs font-medium">
                  Findings ({v.findings.length})
                  <span className="font-normal">{v.dirty ? "– includes unsaved changes" : "– current"}</span>
                </h4>
                <FindingsExplorer
                  compact
                  org={org}
                  findings={v.findings}
                  resourceName={(id) => v.ir.resources.find((r) => r.id === id)?.name}
                  resourceKind={(id) => v.ir.resources.find((r) => r.id === id)?.kind}
                  onSelectResource={focusResource}
                  editable={editable}
                  onOverride={async (findingId, reason) => {
                    if (!edit("Override finding", [{ op: "override_finding", findingId, reason }]))
                      throw new Error("The override was not accepted.");
                  }}
                  onRevoke={async (findingId) => {
                    if (!edit("Revoke override", [{ op: "revoke_override", findingId }]))
                      throw new Error("Could not revoke.");
                  }}
                />
              </div>
              <Annotations ir={v.ir} editable={editable} onEdit={edit} />
            </div>
          )}
        </aside>
      </div>
      <p className="text-fg-muted text-xs">
        Drag from the palette or click an item to add it – drag between handles to connect (only catalog-valid
        connections are accepted) – Delete removes the selection – Ctrl+Z / Ctrl+Shift+Z undo and redo unsaved
        changes – saving creates a new version.
      </p>
    </div>
  );
}

function VersionHistoryPanel({
  overview,
  current,
  editable,
  busy,
  diff,
  onOpen,
  onRestore,
  onCompare,
}: {
  overview: ArchitectureOverview;
  current: number;
  editable: boolean;
  busy: string | null;
  diff: { from: number; to: number; diff: ArchitectureDiff } | null;
  onOpen: (n: number) => void;
  onRestore: (n: number) => void;
  onCompare: (n: number) => void;
}) {
  return (
    <div className="space-y-3">
      <h3 className="text-[13px] font-medium">Version history</h3>
      <p className="text-fg-muted text-xs">
        Restoring copies an earlier version into a new one; nothing is overwritten.
      </p>
      <ol className="divide-line border-line divide-y rounded border">
        {overview.versions.map((ver) => {
          const st = VERSION_STATUS[ver.status];
          return (
            <li
              key={ver.version}
              className={cn("space-y-1.5 px-2.5 py-2 text-[12px]", ver.version === current && "bg-surface")}
            >
              <div className="flex items-center gap-2">
                <Mono>v{ver.version}</Mono>
                <span className="text-fg min-w-0 flex-1 truncate" title={ver.label}>
                  {ver.label}
                </span>
                <StatusBadge status={st.status}>{st.label}</StatusBadge>
              </div>
              <p className="text-fg-muted text-[11px]">
                {SOURCE[ver.source] ?? ver.source}
                {ver.parentVersion ? ` from v${ver.parentVersion}` : ""} – {ver.findingCount} findings
              </p>
              {ver.version === current ? (
                <p className="text-fg-2 text-[11px]">Open in the canvas</p>
              ) : (
                <div className="flex flex-wrap gap-1">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onOpen(ver.version)}
                    aria-label={`Open v${ver.version}`}
                  >
                    Open
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onCompare(ver.version)}
                    aria-label={`Compare v${ver.version} with v${current}`}
                  >
                    Compare
                  </Button>
                  {editable && ver.status !== "rejected" ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy !== null}
                      onClick={() => onRestore(ver.version)}
                      aria-label={`Restore v${ver.version}`}
                    >
                      Restore
                    </Button>
                  ) : null}
                </div>
              )}
            </li>
          );
        })}
      </ol>
      {diff ? (
        <div className="space-y-1.5 text-[12px]" aria-label="Comparison">
          <h4 className="text-fg-muted text-xs font-medium">
            v{diff.from} → v{diff.to}
          </h4>
          {!diff.diff.added.length &&
          !diff.diff.removed.length &&
          !diff.diff.changed.length &&
          !diff.diff.relationshipsAdded.length &&
          !diff.diff.relationshipsRemoved.length ? (
            <p className="text-fg-muted">No differences.</p>
          ) : null}
          {diff.diff.added.map((r) => (
            <p key={`a${r.id}`} className="text-fg-2">
              + {r.name}
            </p>
          ))}
          {diff.diff.removed.map((r) => (
            <p key={`r${r.id}`} className="text-fg-2">
              − {r.name}
            </p>
          ))}
          {diff.diff.changed.map((c) => (
            <p key={`c${c.id}`} className="text-fg-2">
              ~ {c.name}
              {c.properties.length ? `: ${c.properties.map((p) => p.key).join(", ")}` : ""}
              {c.moved ? " (moved)" : ""}
              {c.renamed ? ` (renamed from ${c.renamed.from})` : ""}
            </p>
          ))}
          {diff.diff.relationshipsAdded.map((id) => (
            <p key={`ra${id}`} className="text-fg-2 font-mono text-[11px]">
              + {id}
            </p>
          ))}
          {diff.diff.relationshipsRemoved.map((id) => (
            <p key={`rr${id}`} className="text-fg-2 font-mono text-[11px]">
              − {id}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ImportSummary({ summary, onClose }: { summary: DrawioImportSummary; onClose: () => void }) {
  const sections: [string, string[]][] = [
    [
      "Recognized resources",
      summary.recognized.map((r) => `${r.name} — ${CATALOG[r.kind].label} (from ${r.shape})`),
    ],
    [
      "Imported connections",
      summary.relationships.map((r) => `${r.from} → ${r.to} – ${r.type.replace(/_/g, " ")}`),
    ],
    ["Unmapped shapes (kept as notes)", summary.unmapped.map((u) => `${u.label} (${u.shape})`)],
    ["Unresolved properties", summary.unresolvedProperties],
    ["Warnings to review", summary.warnings],
  ];
  return (
    <section aria-label="Import summary" className="border-line bg-surface space-y-3 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold">
            Imported {summary.diagramName ? `“${summary.diagramName}”` : "diagram"}
          </h3>
          <p className="text-fg-muted text-xs">
            Everything mapped from the diagram is marked for review. Atlas did not invent resources,
            properties or connections; approval stays blocked until you review them.
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close import summary">
          <X aria-hidden />
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {sections.map(([title, items]) => (
          <div key={title} className="min-w-0">
            <p className="text-fg-muted mb-1 text-xs font-medium">
              {title} <Mono className="text-[11px]">{items.length}</Mono>
            </p>
            {items.length ? (
              <ul className="text-fg-2 max-h-40 space-y-0.5 overflow-y-auto text-[12px]">
                {items.map((i) => (
                  <li key={i} className="break-words">
                    {i}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted text-[12px]">None</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export type { ArchitectureIR };
