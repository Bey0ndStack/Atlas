"use client";

import { ArrowUp, Check, LoaderCircle, Pencil, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { RequirementField } from "@atlas/domain";
// Deep import keeps the rest of the domain bundle (zod, XML parser, rules) out of this client chunk.
import { REQUIREMENT_FIELDS } from "@atlas/domain-dist/requirements/fields";
import { StatusDot, type Status } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Alert, Input, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { ApiError, formatValue, requirementsApi, tracked, type RequirementsState } from "./api";

const STATE: Record<string, { status: Status; label: string }> = {
  specified: { status: "success", label: "you said" },
  approved: { status: "success", label: "approved" },
  inferred: { status: "warning", label: "inferred · review" },
  proposed: { status: "warning", label: "proposed" },
  rejected: { status: "danger", label: "rejected" },
  unknown: { status: "idle", label: "unknown" },
};

const MAX_MESSAGE = 8000;
const draftKey = (org: string, project: string) => `atlas:requirements-draft:${org}:${project}`;
const fieldLabel = (path: string) => REQUIREMENT_FIELDS.find((f) => f.path === path)?.label ?? path;

const SECTIONS: { id: RequirementField["section"]; label: string }[] = [
  { id: "workload", label: "Workload" },
  { id: "cloud", label: "Cloud" },
  { id: "traffic", label: "Traffic" },
  { id: "availability", label: "Availability" },
  { id: "data", label: "Data" },
  { id: "security", label: "Security" },
  { id: "budget", label: "Budget" },
  { id: "preferences", label: "Preferences" },
];

/** Parses an edited value from text according to the field kind. Returns undefined when invalid. */
function parseInput(field: RequirementField, raw: string): unknown {
  const t = raw.trim();
  if (!t) return undefined;
  switch (field.kind) {
    case "integer":
      return /^\d+$/.test(t.replace(/[,_\s]/g, "")) ? Number(t.replace(/[,_\s]/g, "")) : undefined;
    case "number":
      return Number.isFinite(Number(t.replace(/[,_\s]/g, ""))) ? Number(t.replace(/[,_\s]/g, "")) : undefined;
    case "region_list":
    case "text_list":
    case "enum_list":
      return t
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    default:
      return t;
  }
}

export function RequirementsWorkspace({
  org,
  project,
  canEdit,
}: {
  org: string;
  project: string;
  canEdit: boolean;
}) {
  const api = useRef(requirementsApi(org, project)).current;
  const [state, setState] = useState<RequirementsState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const wasSending = useRef(false);

  const load = useCallback(async () => {
    try {
      setState(await api.state());
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load requirements.");
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight });
  }, [state?.messages.length, sending]);

  // An unsent draft survives a reload (per tab; storage can be unavailable, so every access is guarded).
  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(draftKey(org, project));
      if (saved) setDraft(saved.slice(0, MAX_MESSAGE));
    } catch {
      /* storage unavailable: the draft just stays in memory */
    }
  }, [org, project]);
  useEffect(() => {
    try {
      if (draft) window.sessionStorage.setItem(draftKey(org, project), draft);
      else window.sessionStorage.removeItem(draftKey(org, project));
    } catch {
      /* ignore */
    }
  }, [draft, org, project]);

  // Return focus to the composer when a send or retry finishes, so keyboard users can keep typing.
  useEffect(() => {
    if (wasSending.current && !sending) inputRef.current?.focus();
    wasSending.current = sending;
  }, [sending]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;
    setSending(true);
    setError(null);
    try {
      await api.send(content);
      setDraft("");
    } catch (err) {
      // When the AI failed the server already stored the message: it is shown in the thread with a Retry, so the
      // draft is cleared instead of inviting a second send that would duplicate it.
      if (err instanceof ApiError && err.code === "ai_unavailable") setDraft("");
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      await load(); // the user message is saved even when the AI fails
      setSending(false);
    }
  }

  async function retry() {
    if (sending) return;
    setSending(true);
    setError(null);
    try {
      await api.retry();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      await load();
      setSending(false);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
  }

  async function decide(d: Parameters<typeof api.decide>[0]) {
    setPending(d.path);
    setError(null);
    try {
      await api.decide(d);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save that change.");
    } finally {
      setPending(null);
    }
  }

  if (loadError) {
    return (
      <Alert
        tone="danger"
        title="Requirements are unavailable"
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
        <LoaderCircle size={16} className="animate-spin" aria-hidden /> Loading requirements…
      </div>
    );
  }

  const editable = canEdit && !state.project.archived;
  const confirmed = 8 - state.missing.length;
  const unanswered = state.messages.at(-1)?.role === "user";

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Conversation */}
      <section
        aria-label="Conversation with the requirements analyst"
        className="border-line flex min-h-[28rem] flex-col self-start rounded-lg border xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)]"
      >
        <header className="border-line flex items-center justify-between gap-3 border-b px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            <Sparkles size={16} strokeWidth={1.5} className="text-fg-muted" aria-hidden />
            Requirements analyst
          </div>
          <span className="text-fg-muted font-mono text-[11px]">rev {state.revision}</span>
        </header>

        <div
          ref={threadRef}
          role="log"
          aria-live="polite"
          aria-label="Conversation"
          tabIndex={0}
          className="max-h-[32rem] min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 xl:max-h-none"
        >
          {state.messages.length === 0 ? (
            <div className="text-fg-2 py-6 text-[13px] leading-relaxed">
              <p className="text-fg font-medium">Describe what you want to build.</p>
              <p className="mt-1">
                For example: “An e-commerce app on AWS for about 50,000 users. It should be highly available,
                cost-conscious, and use containers.” Atlas extracts structured requirements, marks what it
                doesn’t know, and asks only the questions that matter.
              </p>
            </div>
          ) : (
            state.messages.map((m) => (
              <div key={m.id} className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "max-w-[85%] rounded-lg px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap",
                    m.role === "user" ? "bg-elevated text-fg" : "border-line text-fg-2 border",
                  )}
                >
                  {/* dir="auto": Arabic and other right-to-left text lays out correctly, mixed with Latin terms. */}
                  <div dir="auto">{m.content}</div>
                  {m.role === "assistant" && typeof m.meta.provider === "string" ? (
                    <p
                      className="text-fg-muted mt-1.5 font-mono text-[11px]"
                      title={`${String(m.meta.provider)} · ${String(m.meta.model)}`}
                    >
                      rev {String(m.meta.revision)}
                      {Array.isArray(m.meta.applied)
                        ? ` · ${(m.meta.applied as unknown[]).length} field${(m.meta.applied as unknown[]).length === 1 ? "" : "s"} updated`
                        : ""}
                    </p>
                  ) : null}
                </div>
              </div>
            ))
          )}
          {sending ? (
            <p className="text-fg-muted flex items-center gap-2 text-[13px]" role="status">
              <LoaderCircle size={14} className="animate-spin" aria-hidden /> Analyzing…
            </p>
          ) : null}
        </div>

        {state.openQuestions.length ? (
          <div className="border-line border-t px-4 py-3">
            <p className="text-fg-muted text-xs font-medium">Atlas needs to know</p>
            <ol className="mt-1.5 space-y-1">
              {state.openQuestions.map((q) => (
                <li key={q.id} className="text-fg-2 flex gap-2 text-[13px]">
                  <span className="text-fg-muted shrink-0 text-xs font-medium" title={q.field}>
                    {fieldLabel(q.field)}
                  </span>
                  <span>{q.question}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <div className="border-line border-t p-3">
          {error ? (
            <Alert tone="danger" className="mb-3">
              {error}
            </Alert>
          ) : null}
          {unanswered && !sending && editable && state.ai.analystAvailable ? (
            <Alert
              tone="warning"
              title="Your last message has no answer yet"
              className="mb-3"
              action={
                <Button size="sm" onClick={() => void retry()}>
                  Retry analysis
                </Button>
              }
            >
              It is saved. Retrying analyses it again without sending it twice.
            </Alert>
          ) : null}
          {!state.ai.analystAvailable ? (
            <Alert tone="warning" title="AI analyst not configured" className="mb-3">
              No AI provider is configured on the server. You can still fill in requirements manually on the
              right.
            </Alert>
          ) : null}
          {editable ? (
            <form onSubmit={send} aria-label="Reply composer">
              <div className="flex items-end gap-2">
                <Textarea
                  ref={inputRef}
                  dir="auto"
                  aria-label="Message"
                  aria-describedby="draft-hint"
                  placeholder={
                    state.messages.length ? "Answer the questions or add details…" : "Describe your system…"
                  }
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={onKey}
                  disabled={sending || !state.ai.analystAvailable}
                  // 16px on phones stops iOS from zooming the page on focus; the box grows with its content.
                  className="field-sizing-content max-h-48 min-h-16 resize-none overflow-y-auto text-base sm:text-sm"
                  maxLength={MAX_MESSAGE}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="icon"
                  className="size-11 sm:size-8"
                  aria-label="Send"
                  disabled={!draft.trim() || sending || !state.ai.analystAvailable}
                >
                  {sending ? <LoaderCircle className="animate-spin" aria-hidden /> : <ArrowUp aria-hidden />}
                </Button>
              </div>
              <p
                id="draft-hint"
                className={cn(
                  "mt-1.5 flex justify-between gap-3 text-[11px]",
                  draft.length >= MAX_MESSAGE ? "text-danger" : "text-fg-muted",
                )}
              >
                <span>Ctrl or ⌘ + Enter sends. Enter adds a new line.</span>
                {draft.length >= MAX_MESSAGE * 0.8 ? (
                  <span aria-live="polite">
                    {draft.length.toLocaleString("en")} / {MAX_MESSAGE.toLocaleString("en")}
                    {draft.length >= MAX_MESSAGE ? " · limit reached, shorten or split your message" : ""}
                  </span>
                ) : null}
              </p>
            </form>
          ) : (
            <p className="text-fg-muted text-[13px]">
              {state.project.archived ? "Archived projects are read-only." : "You have read-only access."}
            </p>
          )}
        </div>
      </section>

      {/* Requirements IR */}
      <section aria-label="Structured requirements">
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <div>
            <h3 className="text-base font-semibold">Requirements</h3>
            <p className="text-fg-2 text-[13px]">
              {confirmed} of 8 critical requirements confirmed · {state.progress}%
            </p>
          </div>
          {state.missing.length === 0 ? (
            <Link
              href={`/w/${org}/projects/${project}/architecture`}
              className="text-fg hover:text-fg-2 text-[13px] font-medium underline underline-offset-4"
            >
              Continue to architecture →
            </Link>
          ) : (
            <span className="text-fg-muted font-mono text-[11px]">atlas.requirements/v0</span>
          )}
        </div>
        <div className="border-line mt-3 overflow-hidden rounded-lg border">
          {SECTIONS.map((section) => (
            <div key={section.id}>
              <div className="bg-surface border-line text-fg-muted border-b px-4 py-1.5 text-xs font-medium">
                {section.label}
              </div>
              {REQUIREMENT_FIELDS.filter((f) => f.section === section.id).map((f) => (
                <FieldRow
                  key={f.path}
                  field={f}
                  t={tracked(state.ir, f.path)}
                  editable={editable}
                  busy={pending === f.path}
                  onDecide={decide}
                />
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function FieldRow({
  field,
  t,
  editable,
  busy,
  onDecide,
}: {
  field: RequirementField;
  t: ReturnType<typeof tracked>;
  editable: boolean;
  busy: boolean;
  onDecide: (d: {
    action: "set" | "approve" | "reject" | "clear";
    path: string;
    value?: unknown;
  }) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState(false);
  const s = STATE[t.provenance.state] ?? STATE.unknown!;
  const reviewable = t.provenance.state === "inferred" || t.provenance.state === "proposed";

  async function save(e: FormEvent) {
    e.preventDefault();
    const value = parseInput(field, text);
    if (value === undefined) return setInvalid(true);
    await onDecide({ action: "set", path: field.path, value });
    setEditing(false);
  }

  return (
    <div
      className="border-line hover:bg-elevated/60 border-b px-3 py-2.5 transition-colors last:border-b-0 sm:px-4"
      data-path={field.path}
    >
      <div className="flex min-h-7 items-center gap-2 sm:gap-3">
        <span className="text-fg-2 w-28 shrink-0 text-[13px] leading-tight sm:w-44">{field.label}</span>
        {editing ? (
          <form onSubmit={save} className="flex flex-1 items-center gap-1.5">
            {field.values && field.kind === "enum" ? (
              <select
                aria-label={field.label}
                className="border-control bg-surface text-fg h-8 flex-1 rounded border px-2 text-[13px]"
                value={text}
                onChange={(e) => setText(e.target.value)}
              >
                <option value="">Choose…</option>
                {field.values.map((v) => (
                  <option key={v} value={v}>
                    {v.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
            ) : (
              <Input
                aria-label={field.label}
                aria-invalid={invalid}
                className="h-8 flex-1 text-[13px]"
                value={text}
                placeholder={field.kind.endsWith("list") ? "comma-separated" : (field.unit ?? "")}
                onChange={(e) => {
                  setText(e.target.value);
                  setInvalid(false);
                }}
                autoFocus
              />
            )}
            <Button type="submit" size="sm" variant="primary" disabled={busy}>
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <>
            <span
              className={cn(
                "min-w-0 flex-1 truncate font-mono text-xs",
                t.value === undefined ? "text-fg-muted" : "text-fg",
              )}
            >
              {formatValue(t.value)}
              {field.unit && t.value !== undefined ? ` ${field.unit}` : ""}
            </span>
            <span
              className="text-fg-muted inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px]"
              title={s.label}
            >
              <StatusDot status={s.status} />
              <span className="sr-only sm:not-sr-only">{s.label}</span>
            </span>
            {editable ? (
              <span className="flex shrink-0 gap-0.5">
                {reviewable ? (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label={`Approve ${field.label}`}
                      disabled={busy}
                      onClick={() => void onDecide({ action: "approve", path: field.path })}
                    >
                      <Check aria-hidden />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label={`Reject ${field.label}`}
                      disabled={busy}
                      onClick={() => void onDecide({ action: "reject", path: field.path })}
                    >
                      <X aria-hidden />
                    </Button>
                  </>
                ) : null}
                {field.kind !== "literal" ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7"
                    aria-label={`Edit ${field.label}`}
                    disabled={busy}
                    onClick={() => {
                      setText(
                        t.value === undefined
                          ? ""
                          : Array.isArray(t.value)
                            ? t.value.join(", ")
                            : String(t.value),
                      );
                      setEditing(true);
                    }}
                  >
                    <Pencil aria-hidden />
                  </Button>
                ) : null}
              </span>
            ) : null}
          </>
        )}
      </div>
      {reviewable && t.provenance.rationale && !editing ? (
        <p className="text-fg-muted mt-0.5 text-xs sm:pl-[11.75rem]">{t.provenance.rationale}</p>
      ) : null}
      {invalid ? (
        <p className="text-danger mt-0.5 text-xs sm:pl-[11.75rem]">
          That value isn’t valid for {field.label}.
        </p>
      ) : null}
    </div>
  );
}
