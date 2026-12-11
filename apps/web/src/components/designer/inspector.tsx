"use client";

import { Check, Link2, Trash2, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import {
  allowedRelationshipTypes,
  CATALOG,
  type ArchitectureEdit,
  type ArchitectureIR,
  type Finding,
  type Relationship,
  type RelationshipType,
  type Resource,
} from "@atlas/domain";
import { StatusDot, type Status } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Mono } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";

export type EditFn = (label: string, edits: ArchitectureEdit[]) => boolean;

const STATE: Record<string, { status: Status; label: string }> = {
  specified: { status: "success", label: "set by you" },
  approved: { status: "success", label: "approved" },
  proposed: { status: "warning", label: "proposed" },
  inferred: { status: "warning", label: "inferred" },
  unknown: { status: "idle", label: "unknown" },
  rejected: { status: "danger", label: "rejected" },
};
const SEV: Record<Finding["severity"], Status> = {
  critical: "danger",
  high: "danger",
  medium: "warning",
  low: "idle",
  info: "idle",
};
const needsReview = (s: string) => s === "proposed" || s === "inferred";
const field =
  "border-control bg-surface text-fg focus-visible:border-fg h-8 w-full rounded border px-2 text-[13px] outline-none";

export function FindingList({
  findings,
  onSelect,
}: {
  findings: Finding[];
  onSelect?: (id: string) => void;
}) {
  if (!findings.length) return <p className="text-fg-muted text-xs">No findings.</p>;
  return (
    <ul className="space-y-2">
      {findings.map((f) => (
        <li key={f.id} className="text-[12px] leading-snug">
          <button
            type="button"
            className="hover:bg-elevated w-full rounded px-1.5 py-1 text-left"
            onClick={() => f.resourceIds[0] && onSelect?.(f.resourceIds[0])}
          >
            <span className="flex items-center gap-1.5">
              <StatusDot status={SEV[f.severity]} />
              <span className="text-fg-2 text-[11px]">
                {f.severity === "info" ? "informational" : f.severity}
              </span>
              <Mono className="text-[11px]">
                {f.ruleId} v{f.ruleVersion}
              </Mono>
              {f.blocking ? <span className="text-fg text-[11px] font-medium">blocking</span> : null}
              {f.override?.state === "active" ? (
                <span className="text-fg-muted text-[11px]">overridden</span>
              ) : null}
            </span>
            <span className="text-fg mt-0.5 block">{f.message}</span>
            <span className="text-fg-muted mt-0.5 block font-mono text-[11px]">{f.evidence}</span>
            <span className="text-fg-2 mt-0.5 block">→ {f.remediation}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function PropertyRow({
  r,
  k,
  editable,
  onEdit,
}: {
  r: Resource;
  k: string;
  editable: boolean;
  onEdit: EditFn;
}) {
  const spec = CATALOG[r.kind].properties[k]!;
  const t = r.properties[k];
  const st = STATE[t?.provenance.state ?? "unknown"] ?? STATE.unknown!;
  const current = t?.value === undefined ? "" : String(t.value);
  const [value, setValue] = useState(current);
  useEffect(() => setValue(current), [current]);
  const id = `prop-${r.id}-${k}`;

  function save(e?: FormEvent) {
    e?.preventDefault();
    const raw = value.trim();
    if (!raw || raw === current) return;
    let v: string | number | boolean = raw;
    if (spec.type === "number") {
      const n = Number(raw);
      if (!Number.isFinite(n)) return;
      v = n;
    } else if (spec.type === "boolean") v = raw === "true";
    onEdit(`Set ${r.name} ${k}`, [{ op: "set_property", resourceId: r.id, key: k, value: v }]);
  }

  return (
    <form onSubmit={save} className="border-line space-y-1.5 border-t py-2.5 first:border-t-0">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-fg font-mono text-xs">
          {k}
          {spec.required ? <span className="text-fg-muted"> *</span> : null}
        </label>
        <span className="flex items-center gap-1.5 text-[11px]" title={t?.provenance.rationale}>
          <StatusDot status={st.status} />
          <span className="text-fg-muted">{st.label}</span>
        </span>
      </div>
      <div className="flex gap-1.5">
        {spec.type === "enum" || spec.type === "boolean" ? (
          <select
            id={id}
            className={field}
            value={value}
            disabled={!editable}
            onChange={(e) => {
              setValue(e.target.value);
              const raw = e.target.value;
              if (!raw) return;
              onEdit(`Set ${r.name} ${k}`, [
                {
                  op: "set_property",
                  resourceId: r.id,
                  key: k,
                  value: spec.type === "boolean" ? raw === "true" : raw,
                },
              ]);
            }}
          >
            <option value="">{t?.value === undefined ? "Choose…" : "—"}</option>
            {(spec.type === "boolean" ? ["true", "false"] : (spec.values ?? [])).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : (
          <input
            id={id}
            className={field}
            value={value}
            disabled={!editable}
            inputMode={spec.type === "number" ? "decimal" : undefined}
            placeholder={t?.value === undefined ? "Not set" : undefined}
            onChange={(e) => setValue(e.target.value)}
            onBlur={() => save()}
          />
        )}
        {editable && t && needsReview(t.provenance.state) && t.value !== undefined ? (
          <Button
            type="button"
            size="sm"
            title="Approve this value"
            aria-label={`Approve ${k}`}
            onClick={() =>
              onEdit(`Approve ${r.name} ${k}`, [{ op: "approve_property", resourceId: r.id, key: k }])
            }
          >
            <Check aria-hidden />
          </Button>
        ) : null}
        {editable && t?.value !== undefined ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            title="Clear: mark as unknown"
            aria-label={`Clear ${k}`}
            onClick={() =>
              onEdit(`Clear ${r.name} ${k}`, [{ op: "clear_property", resourceId: r.id, key: k }])
            }
          >
            <X aria-hidden />
          </Button>
        ) : null}
      </div>
      <p className="text-fg-muted text-[11px] leading-snug">{spec.description}</p>
    </form>
  );
}

function Connections({
  ir,
  r,
  editable,
  onEdit,
  onSelect,
}: {
  ir: ArchitectureIR;
  r: Resource;
  editable: boolean;
  onEdit: EditFn;
  onSelect: (id: string) => void;
}) {
  const rels = ir.relationships.filter((x) => x.from === r.id || x.to === r.id);
  const others = ir.resources.filter((x) => x.id !== r.id && x.provenance.state !== "rejected");
  const [target, setTarget] = useState("");
  const targetRes = others.find((x) => x.id === target);
  const types = targetRes ? allowedRelationshipTypes(r.kind, targetRes.kind) : [];
  const [type, setType] = useState<RelationshipType | "">("");
  useEffect(() => setType(types[0] ?? ""), [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = (id: string) => ir.resources.find((x) => x.id === id)?.name ?? id;

  return (
    <div className="space-y-2">
      <h4 className="text-fg-muted text-xs font-medium">Connections</h4>
      {rels.length ? (
        <ul className="space-y-1">
          {rels.map((x) => (
            <li key={x.id} className="flex items-center gap-1.5 text-[12px]">
              <StatusDot status={(STATE[x.provenance.state] ?? STATE.unknown!).status} />
              <button
                type="button"
                className="text-fg-2 hover:text-fg min-w-0 flex-1 truncate text-left"
                onClick={() => onSelect(x.from === r.id ? x.to : x.from)}
              >
                {x.from === r.id ? "→" : "←"} <Mono className="text-[11px]">{x.type.replace(/_/g, " ")}</Mono>{" "}
                {name(x.from === r.id ? x.to : x.from)}
              </button>
              {editable && needsReview(x.provenance.state) ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Approve connection ${x.id}`}
                  onClick={() =>
                    onEdit("Approve connection", [{ op: "approve_item", target: "relationship", id: x.id }])
                  }
                >
                  <Check aria-hidden />
                </Button>
              ) : null}
              {editable ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove connection ${x.id}`}
                  onClick={() =>
                    onEdit("Remove connection", [{ op: "remove_relationship", relationshipId: x.id }])
                  }
                >
                  <Trash2 aria-hidden />
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted text-xs">No connections.</p>
      )}
      {editable ? (
        <form
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!target || !type) return;
            if (onEdit(`Connect ${r.name}`, [{ op: "add_relationship", type, from: r.id, to: target }]))
              setTarget("");
          }}
        >
          <label className="sr-only" htmlFor={`conn-target-${r.id}`}>
            Connect to
          </label>
          <select
            id={`conn-target-${r.id}`}
            className={field}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            <option value="">Connect to…</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} ({CATALOG[o.kind].label})
              </option>
            ))}
          </select>
          {targetRes ? (
            types.length ? (
              <div className="flex gap-1.5">
                <label className="sr-only" htmlFor={`conn-type-${r.id}`}>
                  Connection type
                </label>
                <select
                  id={`conn-type-${r.id}`}
                  className={field}
                  value={type}
                  onChange={(e) => setType(e.target.value as RelationshipType)}
                >
                  {types.map((t) => (
                    <option key={t} value={t}>
                      {t.replace(/_/g, " ")}
                    </option>
                  ))}
                </select>
                <Button type="submit" size="sm">
                  <Link2 aria-hidden /> Add
                </Button>
              </div>
            ) : (
              <p className="text-fg-muted text-xs">
                The catalog allows no connection from {CATALOG[r.kind].label} to{" "}
                {CATALOG[targetRes.kind].label}.
              </p>
            )
          ) : null}
        </form>
      ) : null}
    </div>
  );
}

export function ResourceInspector({
  ir,
  r,
  findings,
  editable,
  onEdit,
  onSelect,
}: {
  ir: ArchitectureIR;
  r: Resource;
  findings: Finding[];
  editable: boolean;
  onEdit: EditFn;
  onSelect: (id: string) => void;
}) {
  const spec = CATALOG[r.kind];
  const [name, setName] = useState(r.name);
  useEffect(() => setName(r.name), [r.name]);
  const st = STATE[r.provenance.state] ?? STATE.unknown!;
  const parents = ir.resources.filter((p) => spec.parents.includes(p.kind));
  const mine = findings.filter((f) => f.resourceIds.includes(r.id));
  const keys = Object.keys(spec.properties);

  return (
    <div className="space-y-5" aria-label={`Inspector: ${r.name}`}>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Mono className="text-fg-muted text-[11px]">{spec.label}</Mono>
          <span className="flex items-center gap-1.5 text-[11px]" title={r.provenance.rationale}>
            <StatusDot status={st.status} />
            <span className="text-fg-muted">{st.label}</span>
          </span>
        </div>
        <label className="sr-only" htmlFor="inspector-name">
          Name
        </label>
        <input
          id="inspector-name"
          className={cn(field, "h-9 text-sm font-medium")}
          value={name}
          disabled={!editable}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          onBlur={() =>
            name.trim() &&
            name.trim() !== r.name &&
            onEdit("Rename", [{ op: "rename_resource", resourceId: r.id, name: name.trim() }])
          }
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        />
        <p className="text-fg-muted font-mono text-[11px]">id {r.id}</p>
        {r.provenance.rationale ? <p className="text-fg-2 text-xs">{r.provenance.rationale}</p> : null}
        {editable && needsReview(r.provenance.state) ? (
          <Button
            size="sm"
            className="w-full"
            onClick={() =>
              onEdit(`Approve ${r.name}`, [{ op: "approve_item", target: "resource", id: r.id }])
            }
          >
            <Check aria-hidden />{" "}
            {r.provenance.source.kind === "document" ? "Approve imported mapping" : "Approve resource"}
          </Button>
        ) : null}
      </div>

      {spec.parents.length ? (
        <div className="space-y-1">
          <label className="text-fg-muted text-xs font-medium" htmlFor="inspector-parent">
            Placed in
          </label>
          <select
            id="inspector-parent"
            className={field}
            value={r.parentId ?? ""}
            disabled={!editable}
            onChange={(e) =>
              onEdit("Move into", [{ op: "set_parent", resourceId: r.id, parentId: e.target.value || null }])
            }
          >
            {!spec.parentRequired || !r.parentId ? (
              <option value="">{spec.parentRequired ? "Choose…" : "Outside any network"}</option>
            ) : null}
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      {mine.length ? (
        <div className="space-y-1.5">
          <h4 className="text-fg-muted text-xs font-medium">Findings</h4>
          <FindingList findings={mine} />
        </div>
      ) : null}

      <div>
        <h4 className="text-fg-muted text-xs font-medium">Properties</h4>
        {keys.length ? (
          keys.map((k) => <PropertyRow key={k} r={r} k={k} editable={editable} onEdit={onEdit} />)
        ) : (
          <p className="text-fg-muted mt-1 text-xs">No configurable properties.</p>
        )}
      </div>

      <Connections ir={ir} r={r} editable={editable} onEdit={onEdit} onSelect={onSelect} />

      {editable ? (
        <Button
          variant="danger"
          size="sm"
          className="w-full"
          onClick={() => onEdit(`Delete ${r.name}`, [{ op: "remove_resource", resourceId: r.id }])}
        >
          <Trash2 aria-hidden /> Delete {spec.label.toLowerCase()}
        </Button>
      ) : null}
    </div>
  );
}

export function EdgeInspector({
  ir,
  rel,
  editable,
  onEdit,
}: {
  ir: ArchitectureIR;
  rel: Relationship;
  editable: boolean;
  onEdit: EditFn;
}) {
  const name = (id: string) => ir.resources.find((x) => x.id === id)?.name ?? id;
  const st = STATE[rel.provenance.state] ?? STATE.unknown!;
  return (
    <div className="space-y-3 text-[13px]" aria-label="Inspector: connection">
      <Mono className="text-fg-muted text-[11px]">Connection</Mono>
      <p className="text-fg">
        {name(rel.from)} <span className="text-fg-muted">→</span> {name(rel.to)}
      </p>
      <p className="flex items-center gap-1.5">
        <Mono>{rel.type.replace(/_/g, " ")}</Mono>
        {rel.port?.value ? <Mono>port {String(rel.port.value)}</Mono> : null}
        <StatusDot status={st.status} />
        <span className="text-fg-muted text-[11px]">{st.label}</span>
      </p>
      {rel.provenance.rationale ? <p className="text-fg-2 text-xs">{rel.provenance.rationale}</p> : null}
      {editable ? (
        <div className="flex gap-2">
          {needsReview(rel.provenance.state) ? (
            <Button
              size="sm"
              onClick={() =>
                onEdit("Approve connection", [{ op: "approve_item", target: "relationship", id: rel.id }])
              }
            >
              <Check aria-hidden /> Approve
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="danger"
            onClick={() =>
              onEdit("Remove connection", [{ op: "remove_relationship", relationshipId: rel.id }])
            }
          >
            <Trash2 aria-hidden /> Remove
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function Annotations({
  ir,
  editable,
  onEdit,
}: {
  ir: ArchitectureIR;
  editable: boolean;
  onEdit: EditFn;
}) {
  const [text, setText] = useState("");
  return (
    <div className="space-y-2">
      <h4 className="text-fg-muted text-xs font-medium">Notes</h4>
      {ir.assumptions.length ? (
        <ul className="space-y-1.5">
          {ir.assumptions.map((a) => {
            const pending = needsReview(a.provenance.state);
            return (
              <li
                key={a.id}
                className={cn(
                  "rounded px-2 py-1.5 text-[12px]",
                  pending ? "border-line border border-dashed" : "bg-surface",
                )}
              >
                <p className="text-fg-2">{a.statement}</p>
                {pending && editable ? (
                  <div className="mt-1 flex gap-1.5">
                    <Button
                      size="sm"
                      onClick={() =>
                        onEdit("Acknowledge note", [
                          { op: "resolve_annotation", annotationId: a.id, resolution: "acknowledge" },
                        ])
                      }
                    >
                      Acknowledge
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        onEdit("Remove note", [
                          { op: "resolve_annotation", annotationId: a.id, resolution: "remove" },
                        ])
                      }
                    >
                      Remove
                    </Button>
                  </div>
                ) : pending ? (
                  <p className="text-fg-muted mt-0.5 text-[11px]">needs review</p>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-fg-muted text-xs">No notes yet.</p>
      )}
      {editable ? (
        <form
          className="space-y-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (
              text.trim() &&
              onEdit("Add note", [{ op: "add_annotation", statement: text.trim(), affects: [] }])
            )
              setText("");
          }}
        >
          <label htmlFor="new-note" className="sr-only">
            New note
          </label>
          <textarea
            id="new-note"
            className="border-control bg-surface text-fg focus-visible:border-fg min-h-16 w-full rounded border px-2 py-1.5 text-[13px] outline-none"
            placeholder="Add a note for reviewers…"
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
          />
          <Button type="submit" size="sm" disabled={!text.trim()}>
            Add note
          </Button>
        </form>
      ) : null}
    </div>
  );
}
