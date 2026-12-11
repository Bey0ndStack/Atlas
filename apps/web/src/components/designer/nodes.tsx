"use client";

import { Handle, Position, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import { cn } from "@/lib/cn";
import { AwsIcon } from "./icons";
import type { GroupNodeData, ResourceNodeData, Severity } from "./layout";

/** Severity is a glyph plus colour (never colour alone): "!" blocks, "?" needs review. */
const MARK: Record<Exclude<Severity, null>, { glyph: string; tone: string }> = {
  blocking: { glyph: "!", tone: "text-danger" },
  review: { glyph: "?", tone: "text-warning" },
};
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
      className={cn("shrink-0 leading-none font-semibold", MARK[severity].tone)}
      title={severity === "blocking" ? "Has blocking findings" : "Needs your review"}
      aria-label={severity === "blocking" ? "has blocking findings" : "needs review"}
    >
      {MARK[severity].glyph}
    </span>
  );
}

export const ResourceNode = memo(function ResourceNode({ data, selected }: NodeProps) {
  const d = data as unknown as ResourceNodeData;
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
      <AwsIcon kind={d.resource.kind} size={28} />
      <div className="min-w-0 flex-1">
        <p className="text-fg truncate text-[13px] leading-tight font-medium">{d.label}</p>
        <p className="text-fg-muted truncate font-mono text-[11px] leading-tight">{d.typeLabel}</p>
      </div>
      {d.findingCount ? (
        <span
          className={cn(
            "flex h-5 min-w-5 shrink-0 items-center justify-center gap-1 rounded border px-1 font-mono text-[10px]",
            d.severity === "blocking"
              ? "text-fg border-[var(--atlas-danger)]"
              : d.severity === "review"
                ? "text-fg border-[var(--atlas-warning)]"
                : "border-line text-fg-muted",
          )}
          title={`${d.findingCount} finding${d.findingCount === 1 ? "" : "s"}${d.severity === "blocking" ? ", blocking" : d.severity === "review" ? ", needs review" : ""}`}
          aria-label={`${d.findingCount} finding${d.findingCount === 1 ? "" : "s"}${d.severity === "blocking" ? ", blocking" : ""}`}
        >
          {d.severity ? <SeverityDot severity={d.severity} /> : null}
          {d.findingCount}
        </span>
      ) : null}
      <Handle type="source" position={Position.Bottom} className="atlas-handle" />
    </div>
  );
});

export const GroupNode = memo(function GroupNode({ data, selected }: NodeProps) {
  const d = data as unknown as GroupNodeData;
  return (
    <div
      data-testid={d.resource ? `node-${d.resource.id}` : `az-${d.label}`}
      className={cn(
        "h-full w-full rounded-lg border transition-colors",
        d.kind === "vpc" && "border-line-strong bg-node-tint",
        d.kind === "az" && "border-line border-dashed",
        d.kind === "subnet" &&
          (d.tier === "public"
            ? "border-line-strong bg-node-tint-2 border-dashed"
            : "border-line bg-node-tint-2"),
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
        {d.resource ? <AwsIcon kind={d.resource.kind} tier={d.tier} size={20} /> : null}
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
