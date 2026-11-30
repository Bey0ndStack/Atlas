"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import { cn } from "@/lib/cn";
import { KIND_ICON } from "./icons";
import type { GroupNodeData, ResourceNodeData, Severity } from "./layout";

const DOT: Record<Exclude<Severity, null>, string> = { blocking: "bg-danger", review: "bg-warning" };
const STATE_LABEL: Record<string, string> = {
  specified: "set by you",
  approved: "approved",
  proposed: "proposed",
  inferred: "inferred · review",
  unknown: "unknown",
  rejected: "rejected",
};

function SeverityDot({ severity }: { severity: Severity }) {
  if (!severity) return null;
  return (
    <span
      className={cn("atlas-dot shrink-0", DOT[severity])}
      title={severity === "blocking" ? "Has blocking findings" : "Needs your review"}
      aria-label={severity === "blocking" ? "has blocking findings" : "needs review"}
    />
  );
}

export const ResourceNode = memo(function ResourceNode({ data, selected }: NodeProps) {
  const d = data as unknown as ResourceNodeData;
  const Icon = KIND_ICON[d.resource.kind];
  const state = d.resource.provenance.state;
  return (
    <div
      data-testid={`node-${d.resource.id}`}
      className={cn(
        "atlas-node bg-surface flex h-full w-full items-center gap-2.5 rounded border px-2.5 transition-colors",
        selected ? "border-fg" : "border-line hover:border-line-strong",
        d.dimmed && "opacity-35",
        (state === "inferred" || state === "proposed") && "border-dashed",
      )}
      title={`${d.typeLabel} · ${STATE_LABEL[state] ?? state}`}
    >
      <Handle type="target" position={Position.Top} className="atlas-handle" />
      <Icon size={18} stroke={1.5} className="text-fg-2 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-fg truncate text-[13px] leading-tight font-medium">{d.label}</p>
        <p className="text-fg-muted truncate font-mono text-[11px] leading-tight">{d.typeLabel}</p>
      </div>
      <SeverityDot severity={d.severity} />
      <Handle type="source" position={Position.Bottom} className="atlas-handle" />
    </div>
  );
});

export const GroupNode = memo(function GroupNode({ data, selected }: NodeProps) {
  const d = data as unknown as GroupNodeData;
  const Icon = d.resource ? KIND_ICON[d.resource.kind] : null;
  return (
    <div
      data-testid={d.resource ? `node-${d.resource.id}` : `az-${d.label}`}
      className={cn(
        "h-full w-full rounded-lg border transition-colors",
        d.kind === "vpc" && "border-line-strong bg-[rgba(255,255,255,0.012)]",
        d.kind === "az" && "border-line border-dashed",
        d.kind === "subnet" &&
          (d.tier === "public"
            ? "border-line-strong border-dashed bg-[rgba(255,255,255,0.02)]"
            : "border-line bg-[rgba(255,255,255,0.025)]"),
        selected && "border-fg",
        d.dimmed && "opacity-50",
      )}
    >
      {d.kind !== "az" ? <Handle type="target" position={Position.Top} className="atlas-handle" /> : null}
      <div
        className={cn(
          "atlas-group-header flex h-[28px] items-center gap-2 px-2.5",
          d.kind === "az" && "h-[24px]",
        )}
      >
        {Icon ? <Icon size={14} stroke={1.5} className="text-fg-muted shrink-0" aria-hidden /> : null}
        <span
          className={cn(
            "shrink-0 text-xs",
            d.kind === "az" ? "text-fg-muted font-mono" : "text-fg font-medium",
          )}
        >
          {d.label}
        </span>
        {d.detail && d.kind !== "az" ? (
          <span className="text-fg-muted min-w-0 truncate font-mono text-[11px]">{d.detail}</span>
        ) : null}
        <span className="ml-auto" />
        <SeverityDot severity={d.severity} />
      </div>
      {d.kind !== "az" ? <Handle type="source" position={Position.Bottom} className="atlas-handle" /> : null}
    </div>
  );
});

export const NODE_TYPES = { resource: ResourceNode, group: GroupNode };
