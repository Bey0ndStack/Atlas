"use client";

import { BookOpen, ChevronDown, ExternalLink, LoaderCircle, MapPin, ShieldOff, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { findingKnowledgeQuery, type Finding } from "@atlas/domain";
import { filterFindings, statusOf, type FindingStatus } from "./filters";
import { StatusDot, type Status } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Mono, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { call } from "../architecture/api";

/**
 * Findings explorer (M5). Displays deterministic findings from the rule registry; it never decides whether a
 * rule passes. Overrides are requests to the API, which re-validates and records them with the reason.
 */
export const SEVERITIES: Finding["severity"][] = ["critical", "high", "medium", "low", "info"];
export const SEVERITY_LABEL: Record<Finding["severity"], string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Informational",
};
export const SEVERITY_STATUS: Record<Finding["severity"], Status> = {
  critical: "danger",
  high: "danger",
  medium: "warning",
  low: "idle",
  info: "idle",
};
const CATEGORY_LABEL: Record<Finding["category"], string> = {
  structure: "Structure",
  provenance: "Provenance",
  security: "Security",
  network: "Network",
  availability: "Availability",
};
const ASSESSMENT_LABEL: Record<Finding["assessment"], string> = {
  violation: "Violation",
  recommendation: "Recommendation",
  insufficient_information: "Needs information",
};

export { statusOf, type FindingStatus };
const STATUS_LABEL: Record<FindingStatus, string> = {
  open: "Blocking",
  overridden: "Overridden",
  stale_override: "Override out of date",
  advisory: "Non-blocking",
};

type RuleMeta = { id: string; name: string; knowledgeQuery: string; version: number; category?: string };
type KnowledgeHit = {
  chunkId: string;
  score: number;
  heading: string;
  excerpt: string;
  flags: string[];
  source: { name: string; publisher: string; citationUrl: string | null; scope: string };
};

export type FindingsExplorerProps = {
  org: string;
  findings: Finding[];
  resourceName: (id: string) => string | undefined;
  /** Resource kind, used to aim the related-documentation lookup at the affected resource types. */
  resourceKind?: (id: string) => string | undefined;
  /** Navigation from a finding to its resource on the canvas: a link (findings page) or a callback (designer). */
  resourceHref?: (id: string) => string;
  onSelectResource?: (id: string) => void;
  editable: boolean;
  onOverride?: (findingId: string, reason: string) => Promise<void>;
  onRevoke?: (findingId: string) => Promise<void>;
  compact?: boolean;
};

export function FindingsExplorer(props: FindingsExplorerProps) {
  const { findings, compact } = props;
  const [rules, setRules] = useState<Record<string, RuleMeta>>({});
  useEffect(() => {
    let alive = true;
    call<{ rules: RuleMeta[] }>(`/api/v1/orgs/${encodeURIComponent(props.org)}/rules`)
      .then((r) => alive && setRules(Object.fromEntries(r.rules.map((x) => [x.id, x]))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [props.org]);

  const [severity, setSeverity] = useState<Set<Finding["severity"]>>(new Set());
  const [category, setCategory] = useState<string>("");
  const [rule, setRule] = useState<string>("");
  const [resource, setResource] = useState<string>("");
  const [blocking, setBlocking] = useState<"" | "blocking" | "non_blocking">("");
  const [status, setStatus] = useState<"" | FindingStatus>("");
  const [query, setQuery] = useState("");

  const ruleIds = useMemo(() => [...new Set(findings.map((f) => f.ruleId))].sort(), [findings]);
  const resourceIds = useMemo(() => [...new Set(findings.flatMap((f) => f.resourceIds))].sort(), [findings]);
  const shown = filterFindings(findings, { severity, category, rule, resource, blocking, status, query });
  const counts = SEVERITIES.map((s) => ({ s, n: findings.filter((f) => f.severity === s).length }));
  const blockingCount = findings.filter((f) => f.blocking).length;
  const filtered = shown.length !== findings.length;
  const select =
    "border-line bg-surface text-fg focus-visible:border-fg h-8 rounded border px-2 text-[13px] outline-none";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by severity">
        {counts.map(({ s, n }) => (
          <button
            key={s}
            type="button"
            aria-pressed={severity.has(s)}
            disabled={!n}
            onClick={() =>
              setSeverity((cur) => {
                const next = new Set(cur);
                if (next.has(s)) next.delete(s);
                else next.add(s);
                return next;
              })
            }
            className={cn(
              "border-line text-fg-2 hover:border-line-strong focus-visible:border-fg flex h-7 items-center gap-1.5 rounded border px-2 text-xs transition-colors outline-none disabled:opacity-40",
              severity.has(s) && "bg-elevated text-fg border-line-strong",
            )}
          >
            <StatusDot status={SEVERITY_STATUS[s]} />
            {SEVERITY_LABEL[s]}
            <Mono className="text-fg-muted text-[11px]">{n}</Mono>
          </button>
        ))}
        <span className="text-fg-muted ml-auto text-xs">
          {blockingCount ? `${blockingCount} blocking` : "Nothing blocks approval"}
        </span>
      </div>
      {!compact ? (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <label className="sr-only" htmlFor="f-q">
            Search findings
          </label>
          <input
            id="f-q"
            className={cn(select, "lg:col-span-2")}
            placeholder="Search message or evidence…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            aria-label="Category"
            className={select}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select aria-label="Rule" className={select} value={rule} onChange={(e) => setRule(e.target.value)}>
            <option value="">All rules</option>
            {ruleIds.map((id) => (
              <option key={id} value={id}>
                {id}
                {rules[id] ? ` · ${rules[id]!.name}` : ""}
              </option>
            ))}
          </select>
          <select
            aria-label="Resource"
            className={select}
            value={resource}
            onChange={(e) => setResource(e.target.value)}
          >
            <option value="">All resources</option>
            {resourceIds.map((id) => (
              <option key={id} value={id}>
                {props.resourceName(id) ?? id}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <select
              aria-label="Blocking"
              className={cn(select, "min-w-0 flex-1")}
              value={blocking}
              onChange={(e) => setBlocking(e.target.value as typeof blocking)}
            >
              <option value="">Any blocking</option>
              <option value="blocking">Blocking</option>
              <option value="non_blocking">Non-blocking</option>
            </select>
            <select
              aria-label="Approval status"
              className={cn(select, "min-w-0 flex-1")}
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
            >
              <option value="">Any status</option>
              {Object.entries(STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}
      {filtered ? (
        <p className="text-fg-muted text-xs" role="status">
          Showing {shown.length} of {findings.length} findings.{" "}
          <button
            type="button"
            className="text-fg underline underline-offset-4"
            onClick={() => {
              setSeverity(new Set());
              setCategory("");
              setRule("");
              setResource("");
              setBlocking("");
              setStatus("");
              setQuery("");
            }}
          >
            Clear filters
          </button>
        </p>
      ) : null}
      {shown.length ? (
        <ul className="divide-line border-line divide-y rounded-lg border" aria-label="Findings">
          {shown.map((f) => (
            <FindingRow key={f.id} f={f} rule={rules[f.ruleId]} {...props} />
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted border-line rounded-lg border border-dashed px-4 py-6 text-center text-[13px]">
          {findings.length
            ? "No findings match these filters."
            : "No findings. Every enabled rule passes for this version."}
        </p>
      )}
    </div>
  );
}

function FindingRow({ f, rule, ...p }: FindingsExplorerProps & { f: Finding; rule?: RuleMeta }) {
  const [open, setOpen] = useState(false);
  const st = statusOf(f);
  return (
    <li
      className={cn("text-[13px]", st === "open" && "bg-[var(--atlas-danger-bg)]/20")}
      data-testid={`finding-${f.id}`}
    >
      <button
        type="button"
        className="hover:bg-elevated flex w-full items-start gap-3 px-3 py-2.5 text-left"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="mt-[5px] flex w-24 shrink-0 items-center gap-1.5 max-sm:w-auto">
          <StatusDot status={SEVERITY_STATUS[f.severity]} />
          <span className="text-fg-2 text-xs max-sm:sr-only">{SEVERITY_LABEL[f.severity]}</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="text-fg block">{f.message}</span>
          <span className="text-fg-muted mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <Mono className="text-[11px]">
              {f.ruleId} v{f.ruleVersion}
            </Mono>
            <span>{CATEGORY_LABEL[f.category]}</span>
            <span>· {ASSESSMENT_LABEL[f.assessment]}</span>
            {f.override ? (
              <span>· {f.override.state === "active" ? "overridden" : "override out of date"}</span>
            ) : null}
          </span>
        </span>
        <span
          className={cn(
            "mt-0.5 shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium",
            st === "open"
              ? "text-fg border-[var(--atlas-danger)]"
              : st === "stale_override"
                ? "text-fg border-[var(--atlas-warning)]"
                : "border-line text-fg-muted",
          )}
        >
          {STATUS_LABEL[st]}
        </span>
        <ChevronDown
          size={14}
          className={cn("text-fg-muted mt-1 shrink-0 transition-transform", !open && "-rotate-90")}
          aria-hidden
        />
      </button>
      {open ? <FindingDetail f={f} rule={rule} {...p} /> : null}
    </li>
  );
}

function FindingDetail({ f, rule, ...p }: FindingsExplorerProps & { f: Finding; rule?: RuleMeta }) {
  return (
    <div className="space-y-3 px-3 pb-3 pl-[7.5rem] max-sm:pl-3">
      <dl className="grid gap-2 text-[13px] sm:grid-cols-[110px_minmax(0,1fr)]">
        <dt className="text-fg-muted text-xs">Evidence</dt>
        <dd className="text-fg-2 font-mono text-[12px] break-words">{f.evidence}</dd>
        <dt className="text-fg-muted text-xs">Remediation</dt>
        <dd className="text-fg-2">{f.remediation}</dd>
        <dt className="text-fg-muted text-xs">Resources</dt>
        <dd className="flex flex-wrap gap-1.5">
          {f.resourceIds.length
            ? f.resourceIds.map((id) =>
                p.resourceHref ? (
                  <a
                    key={id}
                    href={p.resourceHref(id)}
                    className="border-line hover:border-line-strong text-fg-2 hover:text-fg inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs"
                  >
                    <MapPin size={12} aria-hidden /> {p.resourceName(id) ?? id}
                  </a>
                ) : p.onSelectResource ? (
                  <button
                    key={id}
                    type="button"
                    onClick={() => p.onSelectResource!(id)}
                    className="border-line hover:border-line-strong text-fg-2 hover:text-fg inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs"
                  >
                    <MapPin size={12} aria-hidden /> {p.resourceName(id) ?? id}
                  </button>
                ) : (
                  <Mono key={id}>{id}</Mono>
                ),
              )
            : "—"}
        </dd>
        {f.references.length ? (
          <>
            <dt className="text-fg-muted text-xs">Rule references</dt>
            <dd>
              <ul className="space-y-0.5">
                {f.references.map((r) => (
                  <li key={r.url}>
                    {r.url.startsWith("http") ? (
                      <a
                        href={r.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-fg-2 hover:text-fg inline-flex items-center gap-1 underline-offset-4 hover:underline"
                      >
                        {r.title} <ExternalLink size={11} aria-hidden />
                      </a>
                    ) : (
                      <span className="text-fg-2">{r.title}</span>
                    )}
                    <span className="text-fg-muted text-xs"> · {r.publisher}</span>
                  </li>
                ))}
              </ul>
            </dd>
          </>
        ) : null}
      </dl>
      <RelatedDocs org={p.org} query={findingKnowledgeQuery(f, rule, (id) => p.resourceKind?.(id))} />
      <OverrideControls f={f} {...p} />
    </div>
  );
}

/** RAG-backed documentation for a finding. Supporting knowledge only; it never changes the finding. */
function RelatedDocs({ org, query }: { org: string; query: string }) {
  const [hits, setHits] = useState<KnowledgeHit[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    call<{ hits: KnowledgeHit[] }>(
      `/api/v1/orgs/${encodeURIComponent(org)}/knowledge/search?q=${encodeURIComponent(query)}&limit=3`,
    )
      .then((r) => alive && setHits(r.hits))
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, [org, query]);
  return (
    <div className="border-line rounded border p-2.5" aria-label="Related documentation">
      <p className="text-fg-muted mb-1.5 flex flex-wrap items-center gap-x-1.5 text-xs font-medium">
        <BookOpen size={13} aria-hidden /> Related documentation
        <span className="font-normal max-sm:basis-full">
          · from the knowledge base; supporting information, not part of the rule result
        </span>
      </p>
      {error ? (
        <p className="text-fg-muted text-xs">The knowledge base is unavailable.</p>
      ) : hits === null ? (
        <p className="text-fg-muted flex items-center gap-1.5 text-xs">
          <LoaderCircle size={12} className="animate-spin" aria-hidden /> Searching…
        </p>
      ) : hits.length ? (
        <ul className="space-y-1.5">
          {hits.map((h) => (
            <li key={h.chunkId} className="text-xs">
              {h.source.citationUrl ? (
                <a
                  href={h.source.citationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-fg underline-offset-4 hover:underline"
                >
                  {h.heading}
                </a>
              ) : (
                <span className="text-fg">{h.heading}</span>
              )}
              <span className="text-fg-muted"> · {h.source.publisher}</span>
              <p className="text-fg-2 mt-0.5 line-clamp-2">{h.excerpt}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-fg-muted text-xs">No indexed documentation matches yet.</p>
      )}
    </div>
  );
}

function OverrideControls({ f, editable, onOverride, onRevoke }: FindingsExplorerProps & { f: Finding }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  if (!editable || !f.overridable) {
    return f.blocking && !f.overridable ? (
      <p className="text-fg-muted text-xs">
        This rule cannot be overridden; change the architecture to resolve it.
      </p>
    ) : null;
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (reason.trim().length < 10 || !onOverride) return;
    setBusy(true);
    setErr(null);
    try {
      await onOverride(f.id, reason.trim());
    } catch (e2) {
      setErr((e2 as Error).message);
      setBusy(false);
    }
  }
  if (f.override?.state === "active")
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-fg-2">
          Overridden: “{f.override.reason}” ·{" "}
          {new Date(f.override.at).toLocaleDateString("en", { dateStyle: "medium" })}
        </span>
        {onRevoke ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              void (async () => {
                setBusy(true);
                try {
                  await onRevoke(f.id);
                } catch (e) {
                  setErr((e as Error).message);
                  setBusy(false);
                }
              })()
            }
          >
            <Undo2 aria-hidden /> Revoke override
          </Button>
        ) : null}
        {err ? <span className="text-danger">{err}</span> : null}
      </div>
    );
  return open ? (
    <form onSubmit={submit} className="space-y-2">
      {f.override?.state === "stale" ? (
        <p className="text-fg-2 text-xs">
          An earlier override (“{f.override.reason}”) no longer applies because the evidence or rule changed.
        </p>
      ) : null}
      <label htmlFor={`ov-${f.id}`} className="text-fg-muted text-xs">
        Why is this acceptable? The reason is recorded in the decision log with your name.
      </label>
      <Textarea
        id={`ov-${f.id}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={2000}
        className="min-h-16"
      />
      <div className="flex items-center gap-2">
        <Button type="submit" size="sm" disabled={busy || reason.trim().length < 10}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <ShieldOff aria-hidden />} Override
          as a new version
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        {reason.trim().length < 10 ? (
          <span className="text-fg-muted text-xs">At least 10 characters.</span>
        ) : null}
      </div>
      {err ? <p className="text-danger text-xs">{err}</p> : null}
    </form>
  ) : (
    <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
      <ShieldOff aria-hidden /> {f.override?.state === "stale" ? "Override again" : "Override with a reason"}
    </Button>
  );
}
