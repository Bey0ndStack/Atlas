"use client";

import {
  AlertTriangle,
  BookOpen,
  ExternalLink,
  LoaderCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { StatusDot, type Status } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, Input, Mono, SkeletonRows, Textarea } from "@/components/ui/primitives";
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
  /** Private documents stored by this workspace against its plan limit (null = unlimited). */
  privateDocuments: { used: number; limit: number | null };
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
const STATE: Record<Source["status"], { status: Status; label: string }> = {
  pending: { status: "warning", label: "Queued" },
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
    <div className="space-y-10">
      <StatusBar status={status} />
      <SearchAndAsk base={base} answering={status.answering} hasIndex={status.chunks > 0} />
      <section aria-labelledby="sources-title" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="sources-title" className="text-base font-semibold">
              Sources
            </h2>
            <p className="text-fg-2 mt-0.5 text-[13px]">
              Platform library curated by Atlas, plus your organization’s private documents (visible only to
              this workspace).
            </p>
          </div>
          {busy ? (
            <span className="text-fg-2 flex items-center gap-1.5 text-xs" role="status">
              <LoaderCircle size={13} className="animate-spin" aria-hidden /> Ingestion in progress
            </span>
          ) : null}
        </div>
        {canManage ? <AddSource base={base} onAdded={load} /> : null}
        <SourcesTable sources={sources} canManage={canManage} base={base} onChanged={load} />
      </section>
    </div>
  );
}

function StatusBar({ status }: { status: Status_ }) {
  const e = status.embeddings;
  return (
    <dl className="border-line grid gap-px overflow-hidden rounded-lg border sm:grid-cols-2 lg:grid-cols-5">
      {[
        [
          "Indexed sources",
          `${status.ready} of ${status.sources}${status.failed ? ` · ${status.failed} failed` : ""}`,
        ],
        ["Passages", String(status.chunks)],
        [
          "Private documents",
          status.privateDocuments.limit === null
            ? `${status.privateDocuments.used} (no plan limit)`
            : `${status.privateDocuments.used} of ${status.privateDocuments.limit} on your plan`,
        ],
        [
          "Embeddings",
          e.configured
            ? `${e.provider} · ${e.model}${e.live ? "" : " (local lexical baseline, not semantic)"}`
            : `${e.provider} not configured (${e.reason ?? "missing key"})`,
        ],
        ["Answers", status.answering ? "AI answers with citations" : "No AI provider: sources only"],
      ].map(([k, v]) => (
        <div key={k} className="bg-surface px-4 py-3">
          <dt className="text-fg-muted text-xs">{k}</dt>
          <dd className="text-fg mt-0.5 text-[13px]">{v}</dd>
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
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState<"search" | "ask" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function search(e?: FormEvent) {
    e?.preventDefault();
    if (!q.trim()) return;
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
    if (!q.trim()) return;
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

  return (
    <section aria-labelledby="search-title" className="space-y-3">
      <h2 id="search-title" className="text-base font-semibold">
        Search the documentation
      </h2>
      <form onSubmit={search} className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Question or keywords</span>
          <Search size={15} className="text-fg-muted absolute top-2.5 left-3" aria-hidden />
          <Input
            className="h-9 pl-9"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="e.g. How do I keep an RDS database out of public subnets?"
            maxLength={500}
          />
        </label>
        <select
          aria-label="Source type"
          className="border-line bg-surface text-fg h-9 rounded border px-2 text-[13px]"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">All sources</option>
          {Object.entries(KIND_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Button type="submit" disabled={!q.trim() || busy !== null || !hasIndex}>
          {busy === "search" ? <LoaderCircle className="animate-spin" aria-hidden /> : <Search aria-hidden />}{" "}
          Search
        </Button>
        {answering ? (
          <Button
            type="button"
            variant="primary"
            disabled={!q.trim() || busy !== null || !hasIndex}
            onClick={() => void ask()}
          >
            {busy === "ask" ? (
              <LoaderCircle className="animate-spin" aria-hidden />
            ) : (
              <Sparkles aria-hidden />
            )}{" "}
            Ask
          </Button>
        ) : null}
      </form>
      {!hasIndex ? (
        <p className="text-fg-muted text-xs">Nothing is indexed yet; add or ingest a source first.</p>
      ) : null}
      {err ? <Alert tone="danger">{err}</Alert> : null}
      {answer?.mode === "answer" && answer.answer ? (
        <div className="border-line bg-surface space-y-2 rounded-lg border p-4" aria-label="Answer">
          <p className="text-fg text-[14px] leading-relaxed">{answer.answer}</p>
          {answer.citations.length ? (
            <ol className="text-fg-2 space-y-1 text-xs">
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
                  · {c.hit.source.publisher}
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
            {answer.provider} · {answer.model}
            {answer.droppedCitations
              ? ` · ${answer.droppedCitations} citation(s) to passages that were not retrieved were removed`
              : ""}
          </p>
        </div>
      ) : answer?.note ? (
        <p className="text-fg-muted text-xs">{answer.note}</p>
      ) : null}
      {hits ? (
        hits.length ? (
          <ul className="divide-line border-line divide-y rounded-lg border" aria-label="Retrieved passages">
            {hits.map((h, i) => (
              <li key={h.chunkId} className="space-y-1 px-4 py-3 text-[13px]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Mono className="text-fg-muted text-[11px]">
                    #{i + 1} · {h.score.toFixed(3)}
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
                      className="text-fg inline-flex items-center gap-1 rounded border border-[var(--atlas-warning)] px-1.5 text-[11px]"
                      title="This passage contains text that tries to instruct an AI. Atlas treats it as data only."
                    >
                      <AlertTriangle size={11} aria-hidden /> instructions detected
                    </span>
                  ) : null}
                </div>
                <p className="text-fg-muted text-xs">
                  {h.source.scope === "organization"
                    ? `${h.source.publisher} · private to this workspace`
                    : `${h.source.publisher} · ${KIND_LABEL[h.source.kind] ?? h.source.kind} · ${h.source.license || "license n/a"}${h.source.version ? ` · ${h.source.version}` : ""}`}
                </p>
                <p className="text-fg-2 line-clamp-3 whitespace-pre-line">{h.excerpt}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-[13px]">No passages match.</p>
        )
      ) : null}
    </section>
  );
}

function AddSource({ base, onAdded }: { base: string; onAdded: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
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
      setName("");
      setUrl("");
      setContent("");
      setOpen(false);
      await onAdded();
    } catch (e2) {
      setErr(msg(e2, "Could not add the source."));
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus aria-hidden /> Add a private document
      </Button>
    );
  return (
    <form
      onSubmit={submit}
      className="border-line bg-surface space-y-3 rounded-lg border p-4"
      aria-label="Add a document"
    >
      <div className="flex gap-1" role="tablist" aria-label="Source type">
        {(["text", "url"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              "h-7 rounded px-2.5 text-xs",
              mode === m ? "bg-elevated text-fg" : "text-fg-2 hover:text-fg",
            )}
          >
            {m === "text" ? "Paste or upload text" : "Documentation URL"}
          </button>
        ))}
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
        <div className="space-y-1">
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
            className="text-fg-2 file:border-line file:bg-elevated file:text-fg text-xs file:mr-2 file:rounded file:border file:px-2 file:py-1"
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
        <Button type="submit" variant="primary" size="sm" disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null} Add and index
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function SourcesTable({
  sources,
  canManage,
  base,
  onChanged,
}: {
  sources: Source[];
  canManage: boolean;
  base: string;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!sources.length)
    return (
      <EmptyState
        icon={<BookOpen />}
        title="No sources yet"
        description="Operators seed the platform library with `npm run kb -- seed`; you can add private documents above."
      />
    );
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
    <div className="border-line overflow-x-auto rounded-lg border">
      <table className="w-full min-w-[760px] text-[13px]">
        <thead className="bg-surface text-fg-muted text-xs">
          <tr>
            <th className="h-9 px-3 text-left font-medium">Source</th>
            <th className="px-3 text-left font-medium">Type</th>
            <th className="px-3 text-left font-medium">Status</th>
            <th className="px-3 text-right font-medium">Passages</th>
            <th className="px-3 text-left font-medium">Last indexed</th>
            <th className="px-3 text-right font-medium">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-line divide-y">
          {sources.map((s) => {
            const st = STATE[s.status];
            const job = s.latestJob;
            return (
              <tr key={s.id} className="align-top" data-testid={`source-${s.documentId}`}>
                <td className="max-w-[340px] px-3 py-2.5">
                  {s.citationUrl ? (
                    <a
                      href={s.citationUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-fg underline-offset-4 hover:underline"
                    >
                      {s.name}
                    </a>
                  ) : (
                    <span className="text-fg">{s.name}</span>
                  )}
                  <p className="text-fg-muted text-xs">
                    {s.scope === "organization"
                      ? "Private to this workspace"
                      : `${s.publisher} · platform · ${s.license}${s.version ? ` · ${s.version}` : ""}`}
                  </p>
                </td>
                <td className="text-fg-2 px-3 py-2.5 text-xs">{KIND_LABEL[s.kind] ?? s.kind}</td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-1.5 text-xs">
                    <StatusDot
                      status={st.status}
                      live={s.status === "ingesting" || job?.status === "running"}
                    />{" "}
                    {st.label}
                    {job && (job.status === "running" || job.status === "queued") ? (
                      <Mono className="text-fg-muted text-[11px]">
                        {job.status === "running" ? job.stage : `retry ${job.attempts}/${job.maxAttempts}`}
                      </Mono>
                    ) : null}
                  </span>
                  {s.lastError ? (
                    <p className="text-fg-muted mt-1 max-w-[260px] text-[11px] break-words">
                      {s.status === "ready" ? "Last update failed: " : ""}
                      {s.lastError}
                    </p>
                  ) : null}
                </td>
                <td className="text-fg-2 px-3 py-2.5 text-right tabular-nums">{s.chunkCount}</td>
                <td className="text-fg-muted px-3 py-2.5 text-xs">{when(s.lastIngestedAt)}</td>
                <td className="px-3 py-2.5 text-right whitespace-nowrap">
                  {canManage && s.scope === "organization" ? (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy === s.id}
                        aria-label={`Re-index ${s.name}`}
                        onClick={() => void act(s.id, () => call(`${base}/sources/${s.id}/ingest`, json({})))}
                      >
                        <RefreshCw aria-hidden />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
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
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
