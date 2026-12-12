"use client";

import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Boxes,
  Clock,
  Cpu,
  ExternalLink,
  FileCode2,
  Layers,
  LoaderCircle,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { SparkIcon } from "@/components/brand/atlas-icons";
import { StatusBadge, type Status } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, Input, Kbd, Mono, SkeletonRows, Textarea } from "@/components/ui/primitives";
import { Select } from "@/components/ui/select";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/cn";
import { ApiError, call, json } from "../architecture/api";

type Job = {
  id: string;
  status: string;
  stage: string | null;
  attempts: number;
  maxAttempts: number;
  error: string | null;
  stats: Record<string, unknown>;
  runAfter: string;
  finishedAt: string | null;
};
type Source = {
  id: string;
  scope: "platform" | "organization";
  name: string;
  publisher: string;
  kind: string;
  docType: string;
  documentId: string;
  url: string | null;
  citationUrl: string | null;
  license: string;
  version: string | null;
  status: "pending" | "ingesting" | "ready" | "failed";
  chunkCount: number;
  embeddingModel: string | null;
  lastError: string | null;
  lastIngestedAt: string | null;
  latestJob: Job | null;
};
type Status_ = {
  embeddings: { provider: string; model: string; live: boolean; configured: boolean; reason?: string };
  answering: boolean;
  sources: number;
  ready: number;
  failed: number;
  chunks: number;
};
type Hit = {
  chunkId: string;
  score: number;
  heading: string;
  anchor: string;
  excerpt: string;
  flags: string[];
  source: {
    id: string;
    name: string;
    publisher: string;
    kind: string;
    license: string;
    version: string | null;
    citationUrl: string | null;
    scope: string;
    lastIngestedAt: string | null;
  };
};
type Answer = {
  mode: "answer" | "sources_only" | "no_sources";
  answer: string | null;
  cited?: boolean;
  citations: { chunkId: string; claim: string; hit: Hit }[];
  droppedCitations: number;
  hits: Hit[];
  note?: string;
  provider?: string;
  model?: string;
};

const KIND_LABEL: Record<string, string> = {
  aws_docs: "AWS documentation",
  well_architected: "Well-Architected",
  aws_architecture: "AWS Architecture",
  terraform_docs: "Terraform",
  provider_docs: "Terraform AWS provider",
  provider_schema: "Provider schema",
  org_private: "Private",
};
const KIND_ICON: Record<string, LucideIcon> = {
  aws_docs: BookOpen,
  well_architected: ShieldCheck,
  aws_architecture: Boxes,
  terraform_docs: FileCode2,
  provider_docs: FileCode2,
  provider_schema: Layers,
  org_private: Lock,
};
const EXAMPLES = [
  "How do I keep an RDS database out of public subnets?",
  "When should an ECS service use a NAT gateway?",
  "What does Multi-AZ change for failover?",
];
const STATE: Record<Source["status"], { status: Status; label: string; icon?: LucideIcon }> = {
  pending: { status: "idle", label: "Queued", icon: Clock },
  ingesting: { status: "warning", label: "Ingesting" },
  ready: { status: "success", label: "Indexed" },
  failed: { status: "danger", label: "Failed" },
};
const msg = (e: unknown, f: string) => (e instanceof ApiError ? e.message : f);
const when = (d: string | null) =>
  d ? new Date(d).toLocaleString("en", { dateStyle: "medium", timeStyle: "short" }) : "—";

export function KnowledgeBase({ org, canManage }: { org: string; canManage: boolean }) {
  const base = `/api/v1/orgs/${encodeURIComponent(org)}/knowledge`;
  const [status, setStatus] = useState<Status_ | null>(null);
  const [sources, setSources] = useState<Source[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"search" | "sources">("search");

  const load = useCallback(async () => {
    try {
      const [st, src] = await Promise.all([
        call<Status_>(`${base}/status`),
        call<{ sources: Source[] }>(`${base}/sources`),
      ]);
      setStatus(st);
      setSources(src.sources);
      setError(null);
    } catch (e) {
      setError(msg(e, "Could not load the knowledge base."));
    }
  }, [base]);
  useEffect(() => {
    void load();
  }, [load]);
  // Poll while ingestion is in progress so progress and failures appear without a reload.
  const busy = sources?.some(
    (s) =>
      s.status === "pending" ||
      s.status === "ingesting" ||
      s.latestJob?.status === "running" ||
      s.latestJob?.status === "queued",
  );
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [busy, load]);

  if (error)
    return (
      <Alert
        tone="danger"
        title="Knowledge base unavailable"
        action={
          <Button size="sm" onClick={() => void load()}>
            Retry
          </Button>
        }
      >
        {error}
      </Alert>
    );
  if (!status || !sources)
    return (
      <div className="space-y-6">
        <SkeletonRows rows={2} label="Loading knowledge base" />
        <SkeletonRows rows={6} label="Loading sources" />
      </div>
    );

  return (
    <div className="space-y-6">
      <StatTiles status={status} />
      <div>
        <Tabs
          idPrefix="kb"
          label="Knowledge base"
          value={tab}
          onValueChange={(v) => setTab(v as "search" | "sources")}
          tabs={[
            { id: "search", label: "Ask and search", icon: <Search aria-hidden /> },
            { id: "sources", label: "Sources", count: sources.length, icon: <BookOpen aria-hidden /> },
          ]}
        />
        <div
          role="tabpanel"
          id={`kb-panel-${tab}`}
          aria-labelledby={`kb-tab-${tab}`}
          tabIndex={-1}
          className="pt-6 outline-none"
        >
          {tab === "search" ? (
            <SearchAndAsk base={base} answering={status.answering} hasIndex={status.chunks > 0} />
          ) : (
            <SourcesPanel
              sources={sources}
              canManage={canManage}
              base={base}
              busy={!!busy}
              onChanged={load}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function StatTiles({ status }: { status: Status_ }) {
  const e = status.embeddings;
  const tiles: { icon: LucideIcon; label: string; value: string; tone?: "danger" }[] = [
    {
      icon: BookOpen,
      label: "Indexed sources",
      value: `${status.ready} of ${status.sources}${status.failed ? ` – ${status.failed} failed` : ""}`,
      tone: status.failed ? "danger" : undefined,
    },
    { icon: Layers, label: "Passages", value: status.chunks.toLocaleString("en") },
    {
      icon: Cpu,
      label: "Embeddings",
      value: e.configured
        ? `${e.provider} – ${e.model}${e.live ? "" : " (local lexical baseline, not semantic)"}`
        : `${e.provider} not configured (${e.reason ?? "missing key"})`,
    },
    {
      icon: Sparkles,
      label: "Answers",
      value: status.answering ? "AI answers with citations" : "No AI provider: sources only",
    },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((t) => (
        <div
          key={t.label}
          className={cn(
            "border-line bg-surface/40 shadow-card flex items-start gap-3 rounded-xl border p-3 sm:p-3.5",
            t.label === "Embeddings" && "col-span-2 lg:col-span-1",
          )}
        >
          <span
            className={cn(
              "border-line bg-elevated hidden size-9 shrink-0 place-items-center rounded-lg border sm:grid",
              t.tone === "danger" ? "text-danger" : "text-accent",
            )}
            aria-hidden
          >
            <t.icon size={17} />
          </span>
          <div className="min-w-0">
            <dt className="text-fg-muted text-xs">{t.label}</dt>
            <dd className="text-fg mt-0.5 text-[13px] leading-snug">{t.value}</dd>
          </div>
        </div>
      ))}
    </dl>
  );
}

function SearchAndAsk({
  base,
  answering,
  hasIndex,
}: {
  base: string;
  answering: boolean;
  hasIndex: boolean;
}) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [mode, setMode] = useState<"search" | "ask">("search");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState<"search" | "ask" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const effective = answering ? mode : "search";

  // "/" jumps to the search box from anywhere on the page, like the tools people already use.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function search() {
    setBusy("search");
    setErr(null);
    setAnswer(null);
    try {
      const r = await call<{ hits: Hit[] }>(
        `${base}/search?q=${encodeURIComponent(q)}&limit=8${kind ? `&kind=${kind}` : ""}`,
      );
      setHits(r.hits);
    } catch (e2) {
      setErr(msg(e2, "Search failed."));
    } finally {
      setBusy(null);
    }
  }
  async function ask() {
    setBusy("ask");
    setErr(null);
    try {
      const r = await call<Answer>(`${base}/ask`, json({ question: q }));
      setAnswer(r);
      setHits(r.hits);
    } catch (e2) {
      setErr(msg(e2, "Could not answer."));
    } finally {
      setBusy(null);
    }
  }
  function submit(e?: FormEvent) {
    e?.preventDefault();
    if (!q.trim() || busy || !hasIndex) return;
    void (effective === "ask" ? ask() : search());
  }
  const disabled = !q.trim() || busy !== null || !hasIndex;

  return (
    <section aria-label="Ask and search" className="space-y-5">
      <form
        onSubmit={submit}
        role="search"
        className="border-control bg-surface shadow-card focus-within:border-focus rounded-2xl border transition-shadow focus-within:shadow-[0_0_0_3px_var(--atlas-focus-halo)]"
      >
        <label className="flex items-center gap-3 px-4">
          <span className="sr-only">Question or keywords</span>
          <Search size={18} className="text-fg-muted shrink-0" aria-hidden />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. How do I keep an RDS database out of public subnets?"
            maxLength={500}
            autoComplete="off"
            className="placeholder:text-fg-muted h-14 min-w-0 flex-1 bg-transparent text-base outline-none focus-visible:shadow-none sm:text-[15px]"
          />
          {q ? (
            <button
              type="button"
              aria-label="Clear"
              onClick={() => {
                setQ("");
                inputRef.current?.focus();
              }}
              className="text-fg-muted hover:text-fg hover:bg-elevated grid size-7 shrink-0 place-items-center rounded-lg transition-colors"
            >
              <X size={15} aria-hidden />
            </button>
          ) : (
            <span className="hidden shrink-0 sm:block" aria-hidden>
              <Kbd>/</Kbd>
            </span>
          )}
        </label>
        <div className="border-line flex flex-wrap items-center gap-2 border-t px-2.5 py-2">
          <Select
            aria-label="Source type"
            size="sm"
            className="w-auto min-w-40 border-transparent bg-transparent shadow-none"
            menuMinWidth={260}
            value={kind}
            onValueChange={setKind}
            options={[
              { value: "", label: "All sources" },
              ...Object.entries(KIND_LABEL).map(([k, v]) => ({
                value: k,
                label: v,
                icon: (() => {
                  const I = KIND_ICON[k] ?? BookOpen;
                  return <I />;
                })(),
              })),
            ]}
          />
          {answering ? (
            <div
              role="radiogroup"
              aria-label="Mode"
              className="border-line bg-sidebar/60 inline-flex gap-0.5 rounded-xl border p-0.5"
            >
              {(["search", "ask"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={mode === m}
                  onClick={() => setMode(m)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-[9px] px-2.5 text-xs font-medium transition-colors [&_svg]:size-3.5",
                    mode === m
                      ? "bg-elevated text-fg shadow-[var(--atlas-seg-shadow)]"
                      : "text-fg-muted hover:text-fg-2",
                  )}
                >
                  {m === "search" ? <Search aria-hidden /> : <Sparkles aria-hidden />}
                  {m === "search" ? "Search" : "Ask"}
                </button>
              ))}
            </div>
          ) : null}
          <Button type="submit" variant="primary" size="sm" className="ml-auto" disabled={disabled}>
            {busy ? (
              <LoaderCircle className="animate-spin" aria-hidden />
            ) : effective === "ask" ? (
              <Sparkles aria-hidden />
            ) : (
              <Search aria-hidden />
            )}
            {effective === "ask" ? "Ask Atlas" : "Search"}
            {!busy ? <ArrowRight className="atlas-btn-nudge" aria-hidden /> : null}
          </Button>
        </div>
      </form>

      {!hasIndex ? (
        <p className="text-fg-muted text-xs">Nothing is indexed yet; add or ingest a source first.</p>
      ) : null}
      {err ? <Alert tone="danger">{err}</Alert> : null}

      {!hits && !answer && !busy && hasIndex ? (
        <div>
          <p className="text-fg-muted mb-2 text-xs font-medium">Try asking</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => {
                  setQ(ex);
                  inputRef.current?.focus();
                }}
                className="border-line bg-surface/40 text-fg-2 hover:border-line-strong hover:bg-elevated hover:text-fg rounded-full border px-3 py-1.5 text-[13px] transition-colors"
              >
                {ex}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {answer?.mode === "answer" && answer.answer ? (
        <div className="border-brand/25 bg-brand/5 space-y-3 rounded-2xl border p-5" aria-label="Answer">
          <p className="text-accent flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
            <SparkIcon size={15} /> Answer
          </p>
          <p className="text-fg text-[14.5px] leading-relaxed">{answer.answer}</p>
          {answer.citations.length ? (
            <ol className="text-fg-2 border-line space-y-1 border-t pt-3 text-xs">
              {answer.citations.map((c, i) => (
                <li key={c.chunkId}>
                  [{i + 1}]{" "}
                  {c.hit.source.citationUrl ? (
                    <a
                      className="text-fg underline-offset-4 hover:underline"
                      href={c.hit.source.citationUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {c.hit.heading}
                    </a>
                  ) : (
                    c.hit.heading
                  )}{" "}
                  – {c.hit.source.publisher}
                  {c.claim ? <span className="text-fg-muted"> — {c.claim}</span> : null}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-fg-muted text-xs">
              The answer cites no retrieved passage; treat it as unsupported.
            </p>
          )}
          <p className="text-fg-muted text-[11px]">
            {answer.provider} – {answer.model}
            {answer.droppedCitations
              ? ` – ${answer.droppedCitations} citation(s) to passages that were not retrieved were removed`
              : ""}
          </p>
        </div>
      ) : answer?.note ? (
        <p className="text-fg-muted text-xs">{answer.note}</p>
      ) : null}

      {hits ? (
        hits.length ? (
          <div className="space-y-2">
            <h3 className="text-fg-muted text-[11px] font-semibold tracking-[0.08em] uppercase">
              {hits.length} retrieved passage{hits.length === 1 ? "" : "s"}
            </h3>
            <ul className="space-y-2" aria-label="Retrieved passages">
              {hits.map((h, i) => (
                <li
                  key={h.chunkId}
                  className="border-line bg-surface/40 hover:border-line-strong space-y-1.5 rounded-xl border px-4 py-3 text-[13px] transition-colors"
                >
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Mono className="bg-elevated rounded-md px-1.5 py-0.5 text-[11px]">
                      #{i + 1} – {h.score.toFixed(3)}
                    </Mono>
                    {h.source.citationUrl ? (
                      <a
                        href={h.source.citationUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-fg inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
                      >
                        {h.heading} <ExternalLink size={11} aria-hidden />
                      </a>
                    ) : (
                      <span className="text-fg font-medium">{h.heading}</span>
                    )}
                    {h.flags.includes("possible_prompt_injection") ? (
                      <span
                        className="text-fg inline-flex items-center gap-1 rounded-md border border-[var(--atlas-warning)] px-1.5 text-[11px]"
                        title="This passage contains text that tries to instruct an AI. Atlas treats it as data only."
                      >
                        <AlertTriangle size={11} aria-hidden /> instructions detected
                      </span>
                    ) : null}
                  </div>
                  <p className="text-fg-muted text-xs">
                    {h.source.scope === "organization"
                      ? `${h.source.publisher} – private to this workspace`
                      : `${h.source.publisher} – ${KIND_LABEL[h.source.kind] ?? h.source.kind} – ${h.source.license || "license n/a"}${h.source.version ? ` – ${h.source.version}` : ""}`}
                  </p>
                  <p className="text-fg-2 line-clamp-3 whitespace-pre-line">{h.excerpt}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-fg-muted text-[13px]">No passages match.</p>
        )
      ) : null}
    </section>
  );
}

function SourcesPanel({
  sources,
  canManage,
  base,
  busy,
  onChanged,
}: {
  sources: Source[];
  canManage: boolean;
  base: string;
  busy: boolean;
  onChanged: () => Promise<void>;
}) {
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState("");
  const [adding, setAdding] = useState(false);
  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return sources.filter(
      (s) =>
        (!kind || s.kind === kind) &&
        (!f || s.name.toLowerCase().includes(f) || s.publisher.toLowerCase().includes(f)),
    );
  }, [sources, filter, kind]);
  const maxChunks = useMemo(() => Math.max(1, ...sources.map((s) => s.chunkCount)), [sources]);

  return (
    <section aria-label="Sources" className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-48 flex-1 sm:max-w-sm">
          <span className="sr-only">Filter sources</span>
          <Search
            size={15}
            className="text-fg-muted pointer-events-none absolute top-2.5 left-3"
            aria-hidden
          />
          <Input
            className="h-9 rounded-[10px] pl-9"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by name or publisher"
          />
        </label>
        <Select
          aria-label="Filter by type"
          className="w-48"
          menuMinWidth={260}
          value={kind}
          onValueChange={setKind}
          options={[
            { value: "", label: "All types" },
            ...Object.entries(KIND_LABEL).map(([k, v]) => ({ value: k, label: v })),
          ]}
        />
        {busy ? (
          <span className="text-fg-2 flex items-center gap-1.5 text-xs" role="status">
            <LoaderCircle size={13} className="animate-spin" aria-hidden /> Ingestion in progress
          </span>
        ) : null}
        {canManage && !adding ? (
          <Button variant="primary" className="ml-auto" onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Add a private document
          </Button>
        ) : null}
      </div>
      <p className="text-fg-muted text-[13px]">
        Platform library curated by Atlas, plus your organization’s private documents (visible only to this
        workspace).
      </p>
      {canManage && adding ? (
        <AddSource base={base} onAdded={onChanged} onClose={() => setAdding(false)} />
      ) : null}
      <SourcesTable
        sources={shown}
        total={sources.length}
        maxChunks={maxChunks}
        canManage={canManage}
        base={base}
        onChanged={onChanged}
      />
    </section>
  );
}

function AddSource({
  base,
  onAdded,
  onClose,
}: {
  base: string;
  onAdded: () => Promise<void>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<"text" | "url">("text");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await call(`${base}/sources`, json(mode === "url" ? { name, url } : { name, content }));
      onClose();
      await onAdded();
    } catch (e2) {
      setErr(msg(e2, "Could not add the source."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="border-line bg-surface/40 shadow-card space-y-4 rounded-2xl border p-5"
      aria-label="Add a document"
    >
      <div className="flex items-center justify-between gap-3">
        <Tabs
          idPrefix="kb-add"
          label="Source type"
          variant="segmented"
          panels={false}
          value={mode}
          onValueChange={(v) => setMode(v as "text" | "url")}
          tabs={[
            { id: "text", label: "Paste or upload text" },
            { id: "url", label: "Documentation URL" },
          ]}
        />
        <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
          <X aria-hidden />
        </Button>
      </div>
      <label className="block space-y-1">
        <span className="text-fg-muted text-xs">Name</span>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={2}
          maxLength={200}
          placeholder="e.g. Platform team runbook"
        />
      </label>
      {mode === "url" ? (
        <label className="block space-y-1">
          <span className="text-fg-muted text-xs">
            HTTPS URL from AWS documentation, Terraform documentation or the Terraform AWS provider on GitHub
          </span>
          <Input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            required
            placeholder="https://docs.aws.amazon.com/…"
          />
        </label>
      ) : (
        <div className="space-y-1.5">
          <label htmlFor="kb-text" className="text-fg-muted text-xs">
            Markdown or plain text (up to 500 KB). Stays private to this workspace.
          </label>
          <Textarea
            id="kb-text"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="min-h-32 font-mono text-[12px]"
            required
            minLength={40}
          />
          <input
            ref={fileRef}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            className="text-fg-2 file:border-line file:bg-elevated file:text-fg text-xs file:mr-2 file:rounded-lg file:border file:px-2.5 file:py-1"
            aria-label="Upload a Markdown or text file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setContent(await f.text());
              if (!name) setName(f.name.replace(/\.[^.]+$/, ""));
            }}
          />
        </div>
      )}
      {err ? <p className="text-danger text-xs">{err}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" variant="primary" disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null} Add and index
        </Button>
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function SourcesTable({
  sources,
  total,
  maxChunks,
  canManage,
  base,
  onChanged,
}: {
  sources: Source[];
  total: number;
  maxChunks: number;
  canManage: boolean;
  base: string;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!total)
    return (
      <EmptyState
        icon={<BookOpen />}
        title="No sources yet"
        description="Operators seed the platform library with `npm run kb -- seed`; you can add private documents above."
      />
    );
  if (!sources.length)
    return <p className="text-fg-muted py-6 text-center text-[13px]">No source matches the filter.</p>;
  async function act(id: string, fn: () => Promise<unknown>) {
    setBusy(id);
    try {
      await fn();
      await onChanged();
    } finally {
      setBusy(null);
    }
  }
  return (
    <Table className="sm:min-w-[680px]">
      <THead>
        <tr>
          <TH>Source</TH>
          <TH className="hidden md:table-cell">Type</TH>
          <TH>Status</TH>
          <TH className="hidden sm:table-cell">Passages</TH>
          <TH className="hidden lg:table-cell">Last indexed</TH>
          <TH className="w-px">
            <span className="sr-only">Actions</span>
          </TH>
        </tr>
      </THead>
      <tbody>
        {sources.map((s) => {
          const st = STATE[s.status];
          const job = s.latestJob;
          const Icon = KIND_ICON[s.kind] ?? BookOpen;
          return (
            <TR key={s.id} className="align-top" data-testid={`source-${s.documentId}`}>
              <TD className="h-auto max-w-[360px] min-w-0 py-3">
                <div className="flex items-start gap-3">
                  <span
                    className="border-line bg-elevated text-fg-2 mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border"
                    aria-hidden
                  >
                    <Icon size={15} />
                  </span>
                  <div className="min-w-0">
                    {s.citationUrl ? (
                      <a
                        href={s.citationUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-fg font-medium underline-offset-4 hover:underline"
                      >
                        {s.name}
                      </a>
                    ) : (
                      <span className="text-fg font-medium">{s.name}</span>
                    )}
                    <p className="text-fg-muted text-xs">
                      {s.scope === "organization"
                        ? "Private to this workspace"
                        : `${s.publisher} – platform – ${s.license}${s.version ? ` – ${s.version}` : ""}`}
                    </p>
                    <p className="text-fg-muted text-xs md:hidden">{KIND_LABEL[s.kind] ?? s.kind}</p>
                  </div>
                </div>
              </TD>
              <TD className="text-fg-2 hidden h-auto py-3 text-xs md:table-cell">
                {KIND_LABEL[s.kind] ?? s.kind}
              </TD>
              <TD className="h-auto py-3">
                <StatusBadge
                  status={st.status}
                  icon={st.icon}
                  live={s.status === "ingesting" || job?.status === "running"}
                >
                  {st.label}
                </StatusBadge>
                {job && (job.status === "running" || job.status === "queued") ? (
                  <Mono className="text-fg-muted mt-1 block text-[11px]">
                    {job.status === "running" ? job.stage : `retry ${job.attempts}/${job.maxAttempts}`}
                  </Mono>
                ) : null}
                {s.lastError ? (
                  <p className="text-fg-muted mt-1 max-w-[260px] text-[11px] break-words">
                    {s.status === "ready" ? "Last update failed: " : ""}
                    {s.lastError}
                  </p>
                ) : null}
              </TD>
              <TD className="hidden h-auto py-3 sm:table-cell">
                <div className="flex items-center gap-2.5">
                  <span
                    className="bg-elevated hidden h-1.5 w-16 overflow-hidden rounded-full lg:block"
                    aria-hidden
                  >
                    <span
                      className="bg-brand/70 block h-full rounded-full"
                      style={{ width: `${Math.max(4, Math.round((s.chunkCount / maxChunks) * 100))}%` }}
                    />
                  </span>
                  <span className="text-fg-2 text-[13px] tabular-nums">{s.chunkCount}</span>
                </div>
              </TD>
              <TD className="text-fg-muted hidden h-auto py-3 text-xs lg:table-cell">
                {when(s.lastIngestedAt)}
              </TD>
              <TD className="h-auto py-3 text-right whitespace-nowrap">
                {canManage && s.scope === "organization" ? (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      disabled={busy === s.id}
                      aria-label={`Re-index ${s.name}`}
                      onClick={() => void act(s.id, () => call(`${base}/sources/${s.id}/ingest`, json({})))}
                    >
                      <RefreshCw aria-hidden />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8"
                      disabled={busy === s.id}
                      aria-label={`Delete ${s.name}`}
                      onClick={() =>
                        window.confirm(`Delete “${s.name}” and its passages?`) &&
                        void act(s.id, () => call(`${base}/sources/${s.id}`, { method: "DELETE" }))
                      }
                    >
                      <Trash2 aria-hidden />
                    </Button>
                  </>
                ) : null}
              </TD>
            </TR>
          );
        })}
      </tbody>
    </Table>
  );
}
