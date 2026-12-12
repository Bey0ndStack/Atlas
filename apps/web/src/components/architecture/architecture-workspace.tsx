"use client";

import {
  Check,
  ChevronDown,
  LoaderCircle,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Split,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { ArchitectureEdit, Dimension, Layer, Priorities } from "@atlas/domain";
// Deep imports keep the rest of the domain bundle (XML parser, rules, Terraform) out of this client chunk.
import { CATALOG } from "@atlas/domain-dist/ir/catalog";
import { LAYER_LABELS, LAYERS } from "@atlas/domain-dist/architecture/combine";
import { DIMENSIONS, DIMENSION_LABELS } from "@atlas/domain-dist/architecture/scoring";
import { StatusBadge, StatusIcon, type Status } from "@/components/ui/badges";
import { SeverityIcon } from "@/components/findings/severity-icon";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, Input, Mono } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import {
  ApiError,
  architectureApi,
  type Alternative,
  type ArchitectureOverview,
  type VersionDetail,
  type VersionStatus,
} from "./api";
import { Select } from "@/components/ui/select";

const VERSION_STATUS: Record<VersionStatus, { status: Status; label: string }> = {
  proposed: { status: "idle", label: "proposed" },
  selected: { status: "warning", label: "selected" },
  rejected: { status: "danger", label: "rejected" },
  draft: { status: "warning", label: "draft" },
  approved: { status: "success", label: "approved" },
  superseded: { status: "idle", label: "superseded" },
};

const PROP_STATE: Record<string, { status: Status; label: string }> = {
  specified: { status: "success", label: "you set" },
  approved: { status: "success", label: "approved" },
  proposed: { status: "warning", label: "proposed" },
  inferred: { status: "warning", label: "inferred" },
  unknown: { status: "idle", label: "unknown" },
  rejected: { status: "danger", label: "rejected" },
};

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

const ArchitectureContext = createContext<{ org: string; project: string }>({ org: "", project: "" });

export function ArchitectureWorkspace({
  org,
  project,
  canEdit,
}: {
  org: string;
  project: string;
  canEdit: boolean;
}) {
  const api = useRef(architectureApi(org, project)).current;
  const [state, setState] = useState<ArchitectureOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setState(await api.overview());
      setLoadError(null);
    } catch (e) {
      setLoadError(message(e, "Could not load the architecture."));
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setError(null);
    try {
      const r = await fn();
      if (r && typeof r === "object" && "alternatives" in r) setState(r as ArchitectureOverview);
      else await load();
    } catch (e) {
      setError(message(e, "Something went wrong. Try again."));
      await load();
    } finally {
      setBusy(null);
    }
  }

  if (loadError) {
    return (
      <Alert
        tone="danger"
        title="Architecture is unavailable"
        action={
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        }
      >
        {loadError}
      </Alert>
    );
  }
  if (!state) {
    return (
      <div
        className="border-line text-fg-muted flex h-40 items-center justify-center gap-2 rounded-lg border text-[13px]"
        aria-busy="true"
      >
        <LoaderCircle size={16} className="animate-spin" aria-hidden /> Loading architecture…
      </div>
    );
  }

  const editable = canEdit && !state.project.archived;
  const req = state.requirements;
  const overviewHref = `/w/${org}/projects/${project}`;

  return (
    <ArchitectureContext.Provider value={{ org, project }}>
      <div className="space-y-10">
        {error ? (
          <Alert tone="danger" title="That didn’t work">
            {error}
          </Alert>
        ) : null}
        {!editable ? (
          <p className="text-fg-2 border-line border-l-2 pl-3 text-[13px]">
            {state.project.archived
              ? "This project is archived; its architecture is read-only."
              : "You have read-only access. Ask an owner, admin or member to make architecture decisions."}
          </p>
        ) : null}

        {/* Requirements gate */}
        {req.approvedRevision === null ? (
          req.missing.length ? (
            <EmptyState
              icon={<Split />}
              title="Requirements come first"
              description={`Atlas needs ${req.missing.length} more critical requirement${req.missing.length === 1 ? "" : "s"} before it can propose architectures.`}
              action={
                <Link className="text-fg underline underline-offset-4" href={overviewHref}>
                  Continue requirements
                </Link>
              }
            />
          ) : (
            <EmptyState
              icon={<Check />}
              title="Approve the requirements"
              description={`Revision ${req.latestRevision} is complete. Approving it freezes the input that alternatives are generated from.`}
              action={
                editable ? (
                  <Button
                    variant="primary"
                    disabled={busy !== null}
                    onClick={() => void run("approve-req", api.approveRequirements)}
                  >
                    {busy === "approve-req" ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
                    Approve revision {req.latestRevision}
                  </Button>
                ) : undefined
              }
            />
          )
        ) : (
          <>
            {req.stale ? (
              <Alert
                tone="warning"
                title="Requirements changed since approval"
                action={
                  editable && !req.missing.length ? (
                    <Button
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => void run("approve-req", api.approveRequirements)}
                    >
                      Approve revision {req.latestRevision}
                    </Button>
                  ) : undefined
                }
              >
                Alternatives use approved revision {req.approvedRevision}; the latest is {req.latestRevision}.
                Approve the new revision, then generate again. Earlier decisions stay in the log.
              </Alert>
            ) : null}

            {!state.set ? (
              <EmptyState
                icon={<Split />}
                title="Generate architecture alternatives"
                description={`Atlas builds 2–3 AWS architectures from requirements revision ${req.approvedRevision} and scores them with explainable rules.${state.ai.architectAvailable ? " An AI architect writes the narrative; a second provider reviews it when available." : " No AI provider is configured, so explanations come from rules."}`}
                action={
                  editable ? (
                    <Button
                      variant="primary"
                      disabled={busy !== null}
                      onClick={() => void run("generate", () => api.generate())}
                    >
                      {busy === "generate" ? (
                        <LoaderCircle className="animate-spin" aria-hidden />
                      ) : (
                        <Sparkles aria-hidden />
                      )}
                      Generate alternatives
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <Alternatives
                state={state}
                editable={editable}
                busy={busy}
                onRescore={(p) => void run("rescore", () => api.rescore(p))}
                onRegenerate={(p) => void run("generate", () => api.generate(p))}
                onDecide={(v, action, rationale) =>
                  void run(`decide-${v}`, () => api.decide(v, action, rationale))
                }
                onChanged={() => void load()}
              />
            )}
          </>
        )}

        {state.working ? (
          <WorkingVersion
            key={`${state.working.version}-${state.working.status}`}
            version={state.working.version}
            api={api}
            editable={editable}
            onChanged={load}
          />
        ) : null}

        {state.versions.length ? <VersionHistory versions={state.versions} /> : null}
      </div>
    </ArchitectureContext.Provider>
  );
}

// ── Alternatives comparison ─────────────────────────────────────────────────

function Alternatives({
  state,
  editable,
  busy,
  onRescore,
  onRegenerate,
  onDecide,
  onChanged,
}: {
  state: ArchitectureOverview;
  editable: boolean;
  busy: string | null;
  onRescore: (p: Priorities) => void;
  onRegenerate: (p: Priorities) => void;
  onDecide: (v: number, action: "select" | "reject" | "reconsider", rationale: string) => void;
  onChanged: () => void;
}) {
  const set = state.set!;
  const alts = state.alternatives;
  const report = set.agentReport;
  const [showWeights, setShowWeights] = useState(false);
  const weights = alts[0]?.score.weights;
  const [priorities, setPriorities] = useState<Priorities>(() => ({ ...(weights ?? {}), ...set.priorities }));

  return (
    <section aria-labelledby="alt-title" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="alt-title" className="text-base font-semibold">
            Alternatives
          </h2>
          <p className="text-fg-2 mt-0.5">
            From requirements <Mono>rev {set.requirementsRevision}</Mono> – narrative{" "}
            {report.narrative === "ai" && report.architect ? (
              <Mono>
                {report.architect.provider} – {report.architect.model}
              </Mono>
            ) : (
              <Mono>rules</Mono>
            )}
            {report.review?.provider ? (
              <>
                {" "}
                – reviewed by <Mono>{report.review.provider}</Mono>
              </>
            ) : null}
          </p>
        </div>
        {editable ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setShowWeights((s) => !s)}
              aria-expanded={showWeights}
            >
              <SlidersHorizontal aria-hidden /> Priorities
            </Button>
            <Button size="sm" disabled={busy !== null} onClick={() => onRegenerate(set.priorities)}>
              {busy === "generate" ? (
                <LoaderCircle className="animate-spin" aria-hidden />
              ) : (
                <RotateCcw aria-hidden />
              )}
              Regenerate
            </Button>
          </div>
        ) : null}
      </div>

      {report.architectError ? (
        <Alert tone="warning" title="The AI architect was unavailable">
          Explanations below come from Atlas’s rules. Scores and designs are unaffected.
        </Alert>
      ) : null}
      {report.architects && report.architects.length > 1 ? (
        <div className="border-line rounded-lg border p-3 text-[13px]" aria-label="Architect panel">
          <p className="flex items-center gap-2 font-medium">
            {report.architectDisagreement ? (
              <>
                <StatusIcon status="warning" /> The architects disagree
              </>
            ) : (
              <>
                <StatusIcon status="success" /> The architects agree
              </>
            )}
            <span className="text-fg-muted text-xs font-normal">
              independent proposals; Atlas does not pick between them
            </span>
          </p>
          <ul className="mt-2 space-y-1">
            {report.architects.map((a) => (
              <li key={a.provider} className="text-fg-2">
                <Mono>{a.provider}</Mono> recommends{" "}
                <span className="text-fg">
                  {alts.find((x) => x.pattern === a.recommendation.pattern)?.summary.name ??
                    a.recommendation.pattern}
                </span>
                : {a.recommendation.reason}
              </li>
            ))}
          </ul>
        </div>
      ) : report.panelNote ? (
        <p className="text-fg-muted text-[13px]">{report.panelNote}</p>
      ) : null}
      {report.excludedRejected?.length ? (
        <p className="text-fg-muted text-[13px]">
          Kept out because you rejected them: <Mono>{report.excludedRejected.join(", ")}</Mono>
        </p>
      ) : null}

      {showWeights && editable ? (
        <form
          className="border-line bg-surface grid gap-x-8 gap-y-3 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-3"
          onSubmit={(e) => {
            e.preventDefault();
            onRescore(priorities);
          }}
        >
          {DIMENSIONS.map((d) => (
            <label key={d} className="flex items-center justify-between gap-3 text-[13px]">
              <span className="text-fg-2">{DIMENSION_LABELS[d]}</span>
              <span className="flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={priorities[d] ?? 1}
                  onChange={(e) => setPriorities((p) => ({ ...p, [d]: Number(e.target.value) }))}
                  className="accent-fg w-28"
                  aria-label={`${DIMENSION_LABELS[d]} weight`}
                />
                <Mono className="w-3 text-right">{priorities[d] ?? 1}</Mono>
              </span>
            </label>
          ))}
          <div className="flex items-center justify-end gap-2 sm:col-span-2 lg:col-span-3">
            <span className="text-fg-muted mr-auto text-xs">
              Weights 0–5. Re-ranking never changes the designs.
            </span>
            <Button type="submit" size="sm" variant="primary" disabled={busy !== null}>
              {busy === "rescore" ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
              Re-rank
            </Button>
          </div>
        </form>
      ) : null}

      <div className={cn("grid gap-4", alts.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2")}>
        {alts.map((a) => (
          <AlternativeCard
            key={a.version}
            alt={a}
            editable={editable}
            busy={busy === `decide-${a.version}`}
            disabled={busy !== null}
            recommended={report.architect?.recommendation.pattern === a.pattern}
            review={report.review?.reviews?.find((r) => r.pattern === a.pattern)}
            onDecide={onDecide}
          />
        ))}
      </div>

      <ScoreTable alts={alts} />
      {editable ? <CombinePanel state={state} onDone={onChanged} /> : null}
    </section>
  );
}

function AlternativeCard({
  alt,
  editable,
  busy,
  disabled,
  recommended,
  review,
  onDecide,
}: {
  alt: Alternative;
  editable: boolean;
  busy: boolean;
  disabled: boolean;
  recommended: boolean;
  review?: { concerns: { severity: string; text: string }[]; agreesWithRecommendation: boolean };
  onDecide: (v: number, action: "select" | "reject" | "reconsider", rationale: string) => void;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const s = alt.summary;
  const blocking = alt.findings.filter((f) => f.blocking).length;
  const st = VERSION_STATUS[alt.status];

  function submitReject(e: FormEvent) {
    e.preventDefault();
    if (!reason.trim()) return;
    onDecide(alt.version, "reject", reason.trim());
    setRejecting(false);
    setReason("");
  }

  return (
    <article
      aria-label={s.name}
      className={cn(
        "border-line flex flex-col rounded-lg border",
        alt.status === "selected" && "border-fg-2",
        alt.status === "rejected" && "opacity-60",
      )}
    >
      <header className="border-line space-y-2 border-b p-4">
        <div className="flex items-center justify-between gap-2">
          <Mono className="text-fg-muted">
            #{alt.rank ?? "–"} – v{alt.version}
          </Mono>
          <div className="flex items-center gap-1.5">
            {recommended ? <StatusBadge status="idle">AI pick</StatusBadge> : null}
            <StatusBadge status={st.status}>{st.label}</StatusBadge>
          </div>
        </div>
        <h3 className="text-[15px] font-semibold">{s.name}</h3>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold tabular-nums">{alt.score.total.toFixed(2)}</span>
          <span className="text-fg-muted text-xs">/ 5 weighted score</span>
        </div>
        {alt.score.flags.length ? (
          <ul className="text-fg-muted space-y-1 text-xs">
            {alt.score.flags.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        ) : null}
      </header>

      <div className="flex-1 space-y-4 p-4 text-[13px] leading-relaxed">
        <p className="text-fg-2">{s.overview}</p>
        <List title="Pros" items={s.pros} />
        <List title="Cons" items={s.cons} />
        <List title="Security" items={s.security} />
        <div>
          <p className="text-fg-muted mb-1 text-xs font-medium">Rough cost assumptions – not a price</p>
          <ul className="text-fg-2 list-dash space-y-0.5 pl-4 marker:text-[var(--atlas-text-disabled)]">
            {s.costAssumptions.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
          <p className="text-fg-muted mt-1 text-[11px] leading-snug">
            {s.cost?.disclaimer ??
              "Rough assumptions from the architecture, not a price. Region-specific monthly estimates from the AWS Price List API come with cost estimation."}
            {s.cost?.excluded.length ? ` Excludes: ${s.cost.excluded.join("; ")}.` : ""}
          </p>
        </div>
        <List title="Open questions" items={s.openQuestions} />
        {review?.concerns.length ? (
          <List
            title={`Reviewer${review.agreesWithRecommendation ? "" : " – disagrees"}`}
            items={review.concerns.map((c) => `${c.severity}: ${c.text}`)}
          />
        ) : null}
        <p className="text-fg-muted text-xs">
          {s.components.map((c) => `${c.count}× ${c.label}`).join(" – ")}
        </p>
        <p className="flex items-center gap-1.5 text-xs">
          <StatusIcon status={blocking ? "warning" : "success"} />
          <span className="text-fg-2">
            {blocking
              ? `${blocking} item${blocking === 1 ? "" : "s"} to resolve before approval`
              : "No blocking findings"}
          </span>
          <span className="text-fg-muted">– confidence {Math.round(s.confidence * 100)}%</span>
        </p>
      </div>

      {editable ? (
        <footer className="border-line border-t p-3">
          {rejecting ? (
            <form onSubmit={submitReject} className="flex flex-col gap-2">
              <Input
                autoFocus
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why reject it? Atlas keeps it out of later proposals."
                aria-label={`Reason for rejecting ${s.name}`}
                maxLength={2000}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => setRejecting(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" variant="danger" disabled={!reason.trim() || disabled}>
                  Reject
                </Button>
              </div>
            </form>
          ) : alt.status === "rejected" ? (
            <Button
              size="sm"
              className="w-full"
              disabled={disabled}
              onClick={() => onDecide(alt.version, "reconsider", "")}
            >
              {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <RotateCcw aria-hidden />}
              Reconsider
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                className="flex-1"
                disabled={disabled || alt.status === "selected"}
                onClick={() => onDecide(alt.version, "select", "")}
              >
                {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Check aria-hidden />}
                {alt.status === "selected" ? "Selected" : "Select"}
              </Button>
              <Button size="sm" variant="ghost" disabled={disabled} onClick={() => setRejecting(true)}>
                <X aria-hidden /> Reject
              </Button>
            </div>
          )}
        </footer>
      ) : null}
    </article>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="text-fg-muted mb-1 text-xs font-medium">{title}</p>
      <ul className="text-fg-2 list-dash space-y-0.5 pl-4 marker:text-[var(--atlas-text-disabled)]">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  );
}

/** Dimension × alternative score matrix; each row expands to the rules that produced the scores. */
function ScoreTable({ alts }: { alts: Alternative[] }) {
  const rows = useMemo(
    () =>
      DIMENSIONS.map((d) => ({
        d,
        weight: alts[0]?.score.weights[d] ?? 1,
        cells: alts.map((a) => a.score.dimensions.find((x) => x.dimension === d)!),
      })),
    [alts],
  );
  return (
    <div className="border-line bg-surface/40 shadow-card relative overflow-x-auto rounded-xl border">
      <table className="w-full border-separate border-spacing-0 text-[13px]">
        <caption className="sr-only">Scores by dimension with the rules that produced them</caption>
        <thead className="bg-sidebar/60">
          <tr>
            <th
              scope="col"
              className="text-fg-muted border-line h-10 border-b px-3 text-left text-[11px] font-semibold tracking-[0.08em] uppercase"
            >
              Dimension
            </th>
            <th
              scope="col"
              className="text-fg-muted border-line h-10 w-16 border-b px-3 text-right text-[11px] font-semibold tracking-[0.08em] uppercase"
            >
              Weight
            </th>
            {alts.map((a) => (
              <th
                key={a.version}
                scope="col"
                className="text-fg-muted border-line h-10 border-b px-3 text-right text-xs font-semibold"
              >
                {a.summary.name.split(" ")[0]} <Mono className="text-fg-muted">v{a.version}</Mono>
              </th>
            ))}
          </tr>
        </thead>
        {rows.map((r) => (
          <ScoreRow key={r.d} d={r.d} weight={r.weight} cells={r.cells} />
        ))}
      </table>
    </div>
  );
}

function ScoreRow({
  d,
  weight,
  cells,
}: {
  d: Dimension;
  weight: number;
  cells: Alternative["score"]["dimensions"];
}) {
  const [open, setOpen] = useState(false);
  const best = Math.max(...cells.map((c) => c.score));
  return (
    <tbody className="[&>tr>td]:border-line [&>tr>th]:border-line [&:not(:last-child)>tr:first-child>td]:border-b [&:not(:last-child)>tr:first-child>th]:border-b">
      <tr className="hover:bg-hover/50 cursor-pointer transition-colors" onClick={() => setOpen((o) => !o)}>
        <th scope="row" className="h-11 px-3 text-left font-normal">
          <button
            type="button"
            className="flex items-center gap-1.5 text-left"
            aria-expanded={open}
            onClick={(e) => {
              e.stopPropagation();
              setOpen((o) => !o);
            }}
          >
            <ChevronDown
              size={14}
              className={cn("text-fg-muted transition-transform", !open && "-rotate-90")}
              aria-hidden
            />
            {DIMENSION_LABELS[d]}
          </button>
        </th>
        <td className="text-fg-muted px-3 text-right font-mono text-xs">×{weight}</td>
        {cells.map((c, i) => (
          <td key={i} className="px-3 text-right">
            <span className={cn("tabular-nums", c.score === best ? "text-fg font-medium" : "text-fg-2")}>
              {c.score}
            </span>
            <span
              className="bg-line ml-2 hidden h-1 w-10 overflow-hidden rounded-sm align-middle sm:inline-block"
              aria-hidden
            >
              <span className="bg-fg-2 block h-full" style={{ width: `${(c.score / 5) * 100}%` }} />
            </span>
          </td>
        ))}
      </tr>
      {open ? (
        <tr>
          <td colSpan={2} />
          {cells.map((c, i) => (
            <td key={i} className="text-fg-2 px-3 pb-3 align-top text-xs">
              <ul className="space-y-1">
                {c.reasons.map((r) => (
                  <li key={r.rule}>
                    <Mono className="text-fg-muted text-[11px]">
                      {r.rule} {r.delta > 0 ? `+${r.delta}` : r.delta < 0 ? r.delta : `=${c.base}`}
                    </Mono>{" "}
                    {r.text}
                  </li>
                ))}
              </ul>
            </td>
          ))}
        </tr>
      ) : null}
    </tbody>
  );
}

function DesignerLink({ version }: { version: number }) {
  const { org, project } = useContext(ArchitectureContext);
  return (
    <Link
      className="text-fg underline underline-offset-4"
      href={`/w/${org}/projects/${project}/design?v=${version}`}
    >
      Open in the designer
    </Link>
  );
}

// ── Combining alternatives ─────────────────────────────────────────────────

function CombinePanel({ state, onDone }: { state: ArchitectureOverview; onDone: () => void }) {
  const candidates = state.versions.filter((v) => v.status !== "rejected" && v.status !== "superseded");
  const [open, setOpen] = useState(false);
  const [base, setBase] = useState<number | "">(candidates[0]?.version ?? "");
  const [donor, setDonor] = useState<number | "">(candidates[1]?.version ?? "");
  const [take, setTake] = useState<Layer[]>(["compute"]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    ok: boolean;
    text: string;
    reasons?: string[];
    version?: number;
  } | null>(null);
  const { org: orgSlug, project } = useContext(ArchitectureContext);
  if (candidates.length < 2) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (base === "" || donor === "" || !take.length) return;
    setBusy(true);
    setResult(null);
    try {
      const r = await architectureApi(orgSlug, project).combine({ base, donor, take });
      setResult({ ok: true, text: `Created v${r.version}.`, version: r.version });
      onDone();
    } catch (err) {
      const reasons = err instanceof ApiError ? err.reasons : undefined;
      setResult({ ok: false, text: message(err, "Could not combine."), reasons });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-line rounded-lg border">
      <button
        type="button"
        className="hover:bg-elevated flex w-full items-center gap-2 px-4 py-3 text-left text-[13px] font-medium"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <ChevronDown
          size={14}
          className={cn("text-fg-muted transition-transform", !open && "-rotate-90")}
          aria-hidden
        />
        Combine alternatives
        <span className="text-fg-muted text-xs font-normal">
          take whole layers from one version into another
        </span>
      </button>
      {open ? (
        <form onSubmit={submit} className="border-line space-y-3 border-t p-4 text-[13px]">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-fg-muted text-xs">Start from</span>
              <Select
                aria-label="Start from"
                value={String(base)}
                onValueChange={(v) => setBase(Number(v))}
                options={candidates.map((v) => ({
                  value: String(v.version),
                  label: `v${v.version} – ${v.label}`,
                }))}
              />
            </label>
            <label className="space-y-1">
              <span className="text-fg-muted text-xs">Take layers from</span>
              <Select
                aria-label="Take layers from"
                value={String(donor)}
                onValueChange={(v) => setDonor(Number(v))}
                options={candidates.map((v) => ({
                  value: String(v.version),
                  label: `v${v.version} – ${v.label}`,
                }))}
              />
            </label>
          </div>
          <fieldset className="space-y-1.5">
            <legend className="text-fg-muted mb-1 text-xs">Layers to take</legend>
            {LAYERS.map((l) => (
              <label key={l} className="text-fg-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-fg"
                  checked={take.includes(l)}
                  onChange={(e) => setTake((t) => (e.target.checked ? [...t, l] : t.filter((x) => x !== l)))}
                />
                {LAYER_LABELS[l]}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" size="sm" disabled={busy || !take.length || base === donor}>
              {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
              Combine into a new version
            </Button>
            <span className="text-fg-muted text-xs">
              Invalid combinations are refused with the reason; nothing is merged blindly.
            </span>
          </div>
          {result ? (
            <Alert
              tone={result.ok ? "success" : "danger"}
              title={result.ok ? "Combined" : "These cannot be combined"}
            >
              {result.ok ? (
                <>
                  {result.text}{" "}
                  <Link
                    className="text-fg underline underline-offset-4"
                    href={`/w/${orgSlug}/projects/${project}/design?v=${result.version}`}
                  >
                    Open in the designer
                  </Link>
                </>
              ) : result.reasons?.length ? (
                <ul className="list-dash pl-4">
                  {result.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              ) : (
                result.text
              )}
            </Alert>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}

// ── Working version: resolve, approve values, approve ─────────────────────

function WorkingVersion({
  version,
  api,
  editable,
  onChanged,
}: {
  version: number;
  api: ReturnType<typeof architectureApi>;
  editable: boolean;
  onChanged: () => Promise<void>;
}) {
  const [detail, setDetail] = useState<VersionDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});

  useEffect(() => {
    api
      .version(version)
      .then(setDetail)
      .catch((e) => setErr(message(e, "Could not load this version.")));
  }, [api, version]);

  if (err)
    return (
      <Alert tone="danger" title="Version unavailable">
        {err}
      </Alert>
    );
  if (!detail) {
    return (
      <div className="text-fg-muted flex items-center gap-2 text-[13px]" aria-busy="true">
        <LoaderCircle size={16} className="animate-spin" aria-hidden /> Loading version {version}…
      </div>
    );
  }

  const unknowns = detail.ir.resources.flatMap((r) =>
    Object.entries(r.properties)
      .filter(([k, t]) => t.provenance.state === "unknown" && CATALOG[r.kind].properties[k]?.required)
      .map(([k]) => ({ r, k, spec: CATALOG[r.kind].properties[k]! })),
  );
  const proposed = detail.ir.resources.reduce(
    (n, r) =>
      n +
      Object.values(r.properties).filter(
        (t) => t.provenance.state === "proposed" || t.provenance.state === "inferred",
      ).length,
    0,
  );
  const otherFindings = detail.findings.filter(
    // Unknown values and pending approvals have their own controls above; list everything else.
    (f) => !["ARCH-006", "ARCH-007", "ARCH-008"].includes(f.ruleId),
  );
  const st = VERSION_STATUS[detail.status];

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key);
    setErr(null);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setErr(message(e, "Could not save that change."));
      setBusy(null);
    }
  }

  function saveValues(e: FormEvent) {
    e.preventDefault();
    const edits: ArchitectureEdit[] = [];
    for (const u of unknowns) {
      const raw = values[`${u.r.id}.${u.k}`]?.trim();
      if (!raw) continue;
      const value = u.spec.type === "number" ? Number(raw) : u.spec.type === "boolean" ? raw === "true" : raw;
      if (u.spec.type === "number" && !Number.isFinite(value)) {
        setErr(`${u.r.name}: ${u.k} must be a number.`);
        return;
      }
      edits.push({ op: "set_property", resourceId: u.r.id, key: u.k, value });
    }
    if (!edits.length) return;
    void act("values", () => api.edit(version, edits, "Resolved unknown values"));
  }

  return (
    <section aria-labelledby="working-title" className="border-line space-y-5 border-t pt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="working-title" className="flex items-center gap-2 text-base font-semibold">
            Working architecture <Mono>v{detail.version}</Mono>
            <StatusBadge status={st.status}>{st.label}</StatusBadge>
          </h2>
          <p className="text-fg-2 mt-0.5">
            {detail.label}
            {detail.parentVersion ? (
              <>
                {" "}
                – edited from <Mono>v{detail.parentVersion}</Mono>
              </>
            ) : null}
            . Every change creates a new version; nothing is overwritten.{" "}
            <DesignerLink version={detail.version} />
          </p>
        </div>
        {editable && detail.status !== "approved" ? (
          <Button
            variant="primary"
            disabled={!detail.generatable || busy !== null}
            title={detail.generatable ? undefined : "Resolve the items below first"}
            onClick={() => void act("approve", () => api.approve(version))}
          >
            {busy === "approve" ? (
              <LoaderCircle className="animate-spin" aria-hidden />
            ) : (
              <Check aria-hidden />
            )}
            Approve for Terraform
          </Button>
        ) : null}
      </div>

      {err ? (
        <Alert tone="danger" title="That didn’t work">
          {err}
        </Alert>
      ) : null}
      {detail.status === "approved" ? (
        <Alert tone="success" title="Approved for Terraform generation">
          Changing it later creates a new version that needs its own approval. You can generate Terraform for
          the supported resource kinds in the Terraform tab; the generated code has not been validated or
          planned yet.
        </Alert>
      ) : null}

      {unknowns.length ? (
        <form onSubmit={saveValues} className="space-y-3">
          <div>
            <h3 className="text-[13px] font-medium">Values only you can provide</h3>
            <p className="text-fg-muted text-xs">
              Atlas never guesses these. Terraform is blocked until they are set.
            </p>
          </div>
          <div className="divide-line border-line divide-y rounded-lg border">
            {unknowns.map((u) => {
              const id = `${u.r.id}.${u.k}`;
              return (
                <div
                  key={id}
                  className="grid items-center gap-2 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]"
                >
                  <label htmlFor={`f-${id}`} className="min-w-0 text-[13px]">
                    <span className="text-fg">{u.r.name}</span> <Mono>{u.k}</Mono>
                    <span className="text-fg-muted block text-xs">{u.spec.description}</span>
                  </label>
                  <Input
                    id={`f-${id}`}
                    value={values[id] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [id]: e.target.value }))}
                    disabled={!editable}
                    inputMode={u.spec.type === "number" ? "numeric" : undefined}
                    placeholder={u.spec.type === "number" ? "e.g. 8080" : "Enter a value"}
                  />
                </div>
              );
            })}
          </div>
          {editable ? (
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={busy !== null}>
                {busy === "values" ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
                Save as new version
              </Button>
            </div>
          ) : null}
        </form>
      ) : null}

      {proposed > 0 ? (
        <Alert
          tone="warning"
          title={`${proposed} proposed value${proposed === 1 ? "" : "s"} need your approval`}
          action={
            editable ? (
              <Button
                size="sm"
                disabled={busy !== null || unknowns.length > 0}
                title={unknowns.length ? "Set the unknown values first" : undefined}
                onClick={() =>
                  void act("approve-values", () =>
                    api.edit(version, [{ op: "approve_all_proposed" }], "Approved proposed values"),
                  )
                }
              >
                {busy === "approve-values" ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
                Approve all
              </Button>
            ) : undefined
          }
        >
          Sizes, retention, Multi-AZ and network settings come from the pattern library. Review them in the
          resource list below before approving.
        </Alert>
      ) : null}

      {otherFindings.length ? (
        <div className="space-y-2">
          <h3 className="text-[13px] font-medium">Findings</h3>
          <ul className="divide-line border-line divide-y rounded-lg border">
            {otherFindings.map((f) => (
              <li key={f.id} className="px-3 py-2.5 text-[13px]">
                <p className="flex items-center gap-2">
                  <SeverityIcon severity={f.severity} />
                  <Mono>{f.ruleId}</Mono>
                  <span className="text-fg">{f.message}</span>
                </p>
                <p className="text-fg-muted mt-1 pl-4 text-xs">{f.remediation}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <ResourceList detail={detail} />
    </section>
  );
}

function ResourceList({ detail }: { detail: VersionDetail }) {
  return (
    <details className="group">
      <summary className="text-fg-2 hover:text-fg flex cursor-pointer list-none items-center gap-1.5 text-[13px]">
        <ChevronDown
          size={14}
          className="text-fg-muted transition-transform group-not-open:-rotate-90"
          aria-hidden
        />
        {detail.ir.resources.length} resources – {detail.ir.relationships.length} connections
      </summary>
      <div className="border-line bg-surface/40 shadow-card relative mt-3 overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[560px] border-separate border-spacing-0 text-[13px]">
          <thead className="bg-sidebar/60">
            <tr>
              <th className="text-fg-muted border-line h-10 border-b px-3 text-left text-[11px] font-semibold tracking-[0.08em] uppercase">
                Resource
              </th>
              <th className="text-fg-muted border-line h-10 border-b px-3 text-left text-[11px] font-semibold tracking-[0.08em] uppercase">
                Properties
              </th>
            </tr>
          </thead>
          <tbody className="[&>tr:not(:last-child)>td]:border-line [&>tr:not(:last-child)>td]:border-b">
            {detail.ir.resources.map((r) => (
              <tr key={r.id} className="hover:bg-hover/40 align-top transition-colors">
                <td className="px-3 py-2.5">
                  <p className="text-fg">{r.name}</p>
                  <Mono className="text-fg-muted text-[11px]">{CATALOG[r.kind].label}</Mono>
                </td>
                <td className="px-3 py-2.5">
                  <dl className="flex flex-wrap gap-x-4 gap-y-1">
                    {Object.entries(r.properties).map(([k, t]) => {
                      const ps = PROP_STATE[t.provenance.state] ?? PROP_STATE.unknown!;
                      return (
                        <div key={k} className="flex items-center gap-1.5 text-xs" title={ps.label}>
                          <StatusIcon status={ps.status} />
                          <dt className="text-fg-muted">{k}</dt>
                          <dd className="text-fg-2 font-mono">
                            {t.value === undefined ? "—" : String(t.value)}
                          </dd>
                        </div>
                      );
                    })}
                    {Object.keys(r.properties).length === 0 ? (
                      <span className="text-fg-muted text-xs">—</span>
                    ) : null}
                  </dl>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

// ── History ────────────────────────────────────────────────────────────────

function VersionHistory({ versions }: { versions: ArchitectureOverview["versions"] }) {
  return (
    <section aria-labelledby="history-title" className="border-line space-y-3 border-t pt-8">
      <h2 id="history-title" className="text-base font-semibold">
        Version history
      </h2>
      <ol className="divide-line border-line divide-y rounded-lg border">
        {versions.map((v) => {
          const st = VERSION_STATUS[v.status];
          return (
            <li
              key={v.version}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-[13px]"
            >
              <Mono className="w-8">v{v.version}</Mono>
              <span className="text-fg min-w-0 flex-1 truncate">{v.label}</span>
              <span className="text-fg-muted hidden text-xs sm:inline">
                {v.source === "user_edit" ? `edit of v${v.parentVersion}` : "generated"}
              </span>
              <StatusBadge status={st.status}>{st.label}</StatusBadge>
              <span className="text-fg-muted w-20 text-right text-xs" title={v.createdAt}>
                {new Date(v.createdAt).toLocaleDateString("en", { month: "short", day: "numeric" })}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
