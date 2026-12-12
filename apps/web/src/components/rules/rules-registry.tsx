"use client";

import { ExternalLink, LoaderCircle, Search, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StatusIcon } from "@/components/ui/badges";
import { SeverityIcon } from "@/components/findings/severity-icon";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, Mono, SkeletonRows, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { ApiError, call, json } from "../architecture/api";
import { SEVERITIES, SEVERITY_LABEL } from "../findings/severity";

import { filterRules } from "./filters";

type Rule = {
  id: string;
  name: string;
  version: number;
  category: "structure" | "provenance" | "security" | "network" | "availability";
  description: string;
  severity: (typeof SEVERITIES)[number];
  resourceKinds: string[] | "all";
  requiredEvidence: string;
  remediation: string;
  blocking: boolean;
  overridable: boolean;
  references: { title: string; url: string; publisher: string }[];
  canDisable: boolean;
  knowledgeQuery: string;
  enabled: boolean;
  setting: { reason: string; updatedAt: string } | null;
};
const CATEGORY: Record<Rule["category"], string> = {
  structure: "Structure",
  provenance: "Provenance",
  security: "Security",
  network: "Network",
  availability: "Availability",
};

export function RulesRegistry({ org, canManage }: { org: string; canManage: boolean }) {
  const base = `/api/v1/orgs/${encodeURIComponent(org)}/rules`;
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [severity, setSeverity] = useState("");
  const [mode, setMode] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const detailRef = useRef<HTMLElement>(null);
  // On narrow screens the details sit below the table: bring them into view when a rule is chosen.
  const choose = (id: string) => {
    setSelected(id);
    if (window.matchMedia("(max-width: 1023px)").matches)
      requestAnimationFrame(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const load = useCallback(async () => {
    try {
      setRules((await call<{ rules: Rule[] }>(base)).rules);
      setError(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load rules.");
    }
  }, [base]);
  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(
    () => filterRules(rules ?? [], { q, category, severity, mode }),
    [rules, q, category, severity, mode],
  );

  if (error)
    return (
      <Alert
        tone="danger"
        title="Rules are unavailable"
        action={
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        }
      >
        {error}
      </Alert>
    );
  if (!rules) return <SkeletonRows rows={8} label="Loading rules" />;
  const current = rules.find((r) => r.id === selected) ?? null;
  const select =
    "border-control bg-surface text-fg focus-visible:border-fg h-8 w-full min-w-0 rounded border px-2 text-[13px] outline-none";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="min-w-0 space-y-3">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative sm:col-span-2 lg:col-span-1">
            <span className="sr-only">Search rules</span>
            <Search size={14} className="text-fg-muted absolute top-2 left-2.5" aria-hidden />
            <input
              className={cn(select, "pl-8")}
              placeholder="Search rules…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          <select
            aria-label="Category"
            className={select}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">All categories</option>
            {Object.entries(CATEGORY).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Severity"
            className={select}
            value={severity}
            onChange={(e) => setSeverity(e.target.value)}
          >
            <option value="">All severities</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABEL[s]}
              </option>
            ))}
          </select>
          <select
            aria-label="Behaviour"
            className={select}
            value={mode}
            onChange={(e) => setMode(e.target.value)}
          >
            <option value="">Any behaviour</option>
            <option value="blocking">Blocking</option>
            <option value="advisory">Non-blocking</option>
            <option value="overridable">Overridable</option>
            <option value="disabled">Disabled here</option>
          </select>
        </div>
        <p className="text-fg-muted text-xs" role="status">
          {shown.length} of {rules.length} rules – {rules.filter((r) => !r.enabled).length} disabled in this
          workspace
        </p>
        {shown.length ? (
          <div className="border-line relative overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead className="bg-surface text-fg-muted text-xs">
                <tr>
                  <th className="h-9 px-3 text-left font-medium">Rule</th>
                  <th className="px-3 text-left font-medium">Category</th>
                  <th className="px-3 text-left font-medium">Severity</th>
                  <th className="px-3 text-left font-medium">Behaviour</th>
                  <th className="px-3 text-right font-medium">State</th>
                </tr>
              </thead>
              <tbody className="divide-line divide-y">
                {shown.map((r) => (
                  <tr
                    key={r.id}
                    className={cn("hover:bg-elevated cursor-pointer", selected === r.id && "bg-surface")}
                    onClick={() => choose(r.id)}
                  >
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        className="text-left outline-none focus-visible:underline"
                        onClick={() => choose(r.id)}
                        aria-pressed={selected === r.id}
                      >
                        <Mono className="text-fg-muted mr-2 text-[11px]">{r.id}</Mono>
                        <span className="text-fg">{r.name}</span>
                      </button>
                    </td>
                    <td className="text-fg-2 px-3">{CATEGORY[r.category]}</td>
                    <td className="px-3">
                      <span className="text-fg-2 flex items-center gap-1.5">
                        <SeverityIcon severity={r.severity} /> {SEVERITY_LABEL[r.severity]}
                      </span>
                    </td>
                    <td className="text-fg-2 px-3 text-xs">
                      {r.blocking ? "Blocking" : "Non-blocking"}
                      {r.overridable ? " – overridable" : ""}
                    </td>
                    <td className="px-3 text-right text-xs">
                      {r.enabled ? (
                        <span className="text-fg-2">Enabled</span>
                      ) : (
                        <span className="text-fg font-medium">Disabled</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={<ShieldCheck />}
            title="No rules match"
            description="Try a different search or clear the filters."
          />
        )}
      </div>
      <aside
        ref={detailRef}
        aria-label="Rule details"
        className="border-line relative self-start rounded-lg border p-4 lg:sticky lg:top-4"
      >
        {current ? (
          <RuleDetail
            key={current.id}
            rule={current}
            canManage={canManage}
            onSave={async (enabled, reason) =>
              setRules(
                (
                  await call<{ rules: Rule[] }>(`${base}/${current.id}`, {
                    ...json({ enabled, reason }),
                    method: "PUT",
                  })
                ).rules,
              )
            }
          />
        ) : (
          <p className="text-fg-muted text-[13px]">
            Select a rule to see what it checks, the evidence it reports and how to resolve it.
          </p>
        )}
      </aside>
    </div>
  );
}

function RuleDetail({
  rule,
  canManage,
  onSave,
}: {
  rule: Rule;
  canManage: boolean;
  onSave: (enabled: boolean, reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save(enabled: boolean) {
    setBusy(true);
    setErr(null);
    try {
      await onSave(enabled, reason.trim());
      setReason("");
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : "Could not save.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4 text-[13px]">
      <div>
        <Mono className="text-fg-muted text-[11px]">
          {rule.id} – version {rule.version}
        </Mono>
        <h3 className="mt-1 text-[15px] font-semibold">{rule.name}</h3>
        <p className="text-fg-2 mt-1">{rule.description}</p>
      </div>
      <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2">
        <dt className="text-fg-muted text-xs">Severity</dt>
        <dd className="flex items-center gap-1.5">
          <SeverityIcon severity={rule.severity} /> {SEVERITY_LABEL[rule.severity]}{" "}
          <span className="text-fg-muted text-xs">(default; evidence can raise it)</span>
        </dd>
        <dt className="text-fg-muted text-xs">Behaviour</dt>
        <dd className="text-fg-2">
          {rule.blocking ? "Blocks Terraform approval" : "Reported, does not block"}
          {rule.overridable
            ? "; can be overridden with a recorded reason"
            : rule.blocking
              ? "; cannot be overridden"
              : ""}
        </dd>
        <dt className="text-fg-muted text-xs">Applies to</dt>
        <dd className="text-fg-2">
          {rule.resourceKinds === "all"
            ? "Every resource"
            : rule.resourceKinds.map((k) => k.replace("aws.", "")).join(", ")}
        </dd>
        <dt className="text-fg-muted text-xs">Evidence</dt>
        <dd className="text-fg-2">{rule.requiredEvidence}</dd>
        <dt className="text-fg-muted text-xs">Remediation</dt>
        <dd className="text-fg-2">{rule.remediation}</dd>
        <dt className="text-fg-muted text-xs">References</dt>
        <dd>
          <ul className="space-y-1">
            {rule.references.map((r) => (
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
              </li>
            ))}
          </ul>
        </dd>
      </dl>
      <div className="border-line space-y-2 border-t pt-3">
        <p className="flex items-center gap-1.5">
          <StatusIcon status={rule.enabled ? "success" : "idle"} />{" "}
          {rule.enabled ? "Enabled in this workspace" : "Disabled in this workspace"}
        </p>
        {rule.setting?.reason ? (
          <p className="text-fg-muted text-xs">Reason: “{rule.setting.reason}”</p>
        ) : null}
        {!rule.canDisable ? (
          <p className="text-fg-muted text-xs">
            {rule.category === "structure" || rule.category === "provenance"
              ? "This rule protects the integrity of the architecture model and is always on."
              : "This rule cannot be disabled; a blocking finding can only be resolved by changing the architecture."}
          </p>
        ) : canManage ? (
          rule.enabled ? (
            <div className="space-y-2">
              <label htmlFor="rule-reason" className="text-fg-muted text-xs">
                Why disable it? Recorded in the activity log.
              </label>
              <Textarea
                id="rule-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="min-h-16"
                maxLength={2000}
              />
              <Button
                size="sm"
                variant="danger"
                disabled={busy || reason.trim().length < 10}
                onClick={() => void save(false)}
              >
                {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null} Disable rule
              </Button>
            </div>
          ) : (
            <Button size="sm" disabled={busy} onClick={() => void save(true)}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null} Enable rule
            </Button>
          )
        ) : (
          <p className="text-fg-muted text-xs">Only owners and admins can change rule settings.</p>
        )}
        {err ? <p className="text-danger text-xs">{err}</p> : null}
      </div>
    </div>
  );
}
