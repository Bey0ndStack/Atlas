"use client";

import { ArrowRight, ArrowUp, Check, CircleHelp, LoaderCircle, Pencil, Square, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type RefObject,
} from "react";
import type { RequirementField } from "@atlas/domain";
// Deep import keeps the rest of the domain bundle (zod, XML parser, rules) out of this client chunk.
import { REQUIREMENT_FIELDS } from "@atlas/domain-dist/requirements/fields";
import { SparkIcon } from "@/components/brand/atlas-icons";
import { StatusBadge, type Status } from "@/components/ui/badges";
import { Button, ButtonLink } from "@/components/ui/button";
import { Alert, Input, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { ApiError, formatValue, requirementsApi, tracked, type Message, type RequirementsState } from "./api";
import { useRevealedText } from "./use-revealed-text";
import { Select } from "@/components/ui/select";

const STATE: Record<string, { status: Status; label: string }> = {
  specified: { status: "success", label: "you said" },
  approved: { status: "success", label: "approved" },
  inferred: { status: "warning", label: "inferred – review" },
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
  // The answer being written right now (null when idle), and the stored message that is finishing its reveal.
  const [live, setLive] = useState<{ user: string | null; text: string } | null>(null);
  const [reveal, setReveal] = useState<{ id: string; from: number } | null>(null);
  const liveShown = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const stickToBottom = useRef(true);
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
  // While an answer is being written, follow it, unless the reader scrolled up to look at something earlier.
  const followAnswer = useCallback(() => {
    const el = threadRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, []);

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

  /**
   * Sends a message (or retries the unanswered one) and shows the answer as it is written. The user's message is
   * saved by the server before the model runs, so Stop, a dropped connection or an AI failure never loses it.
   */
  async function run(kind: "send" | "retry", content = "") {
    if (sending) return;
    const abort = new AbortController();
    abortRef.current = abort;
    setSending(true);
    setError(null);
    setReveal(null);
    liveShown.current = 0;
    stickToBottom.current = true;
    setLive({ user: kind === "send" ? content : null, text: "" });
    if (kind === "send") setDraft("");
    let streamed = "";
    const opts = {
      signal: abort.signal,
      onDelta: (t: string) => {
        streamed += t;
        setLive((l) => (l ? { ...l, text: streamed } : l));
      },
    };
    try {
      const result = kind === "send" ? await api.sendStream(content, opts) : await api.retryStream(opts);
      const next = await api.state();
      // Continue the reveal where the streamed text stopped, if it is the same text as the stored reply.
      const seen = liveShown.current;
      const from = result.message.content.startsWith(streamed.slice(0, seen)) ? seen : 0;
      setState(next);
      setLoadError(null);
      setReveal({ id: result.message.id, from });
    } catch (err) {
      const stopped = err instanceof DOMException && err.name === "AbortError";
      if (!stopped) setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      try {
        const next = await api.state();
        setState(next);
        // Put the text back if the server never received it, so nothing the user typed is lost.
        const last = next.messages.at(-1);
        if (kind === "send" && !(last?.role === "user" && last.content === content))
          setDraft((d) => d || content);
      } catch {
        if (kind === "send") setDraft((d) => d || content);
      }
    } finally {
      setLive(null);
      abortRef.current = null;
      setSending(false);
    }
  }

  function send(e?: FormEvent) {
    e?.preventDefault();
    const content = draft.trim();
    if (!content || sending) return;
    void run("send", content);
  }

  function retry() {
    void run("retry");
  }

  function stop() {
    abortRef.current?.abort();
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
    if (e.key === "Escape" && sending) stop();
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
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Conversation */}
      <section
        aria-label="Conversation with the requirements analyst"
        className="border-line bg-surface/40 shadow-card flex h-[min(46rem,calc(100dvh-10rem))] min-h-[30rem] flex-col self-start overflow-hidden rounded-2xl border xl:sticky xl:top-6"
      >
        <header className="border-line bg-sidebar/50 flex items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
          <div className="flex items-center gap-3">
            <span className="bg-brand/15 text-accent border-brand/25 grid size-9 place-items-center rounded-xl border">
              <SparkIcon size={18} />
            </span>
            <div className="leading-tight">
              <p className="text-[13px] font-semibold">Requirements analyst</p>
              <p className="text-fg-muted text-xs">Asks only what changes the design</p>
            </div>
          </div>
          <span className="text-fg-muted border-line bg-elevated/60 rounded-md border px-1.5 py-0.5 font-mono text-[11px]">
            rev {state.revision}
          </span>
        </header>

        <div
          ref={threadRef}
          role="log"
          aria-live="polite"
          aria-label="Conversation"
          tabIndex={0}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-5 sm:px-5"
        >
          {state.messages.length === 0 && !live ? (
            <div className="flex h-full flex-col justify-center py-4">
              <span className="bg-brand/15 text-accent border-brand/25 grid size-11 place-items-center rounded-2xl border">
                <SparkIcon size={22} />
              </span>
              <p className="text-fg mt-4 text-base font-semibold">Describe what you want to build</p>
              <p className="text-fg-2 mt-1 max-w-md text-[13px] leading-relaxed">
                Atlas turns it into structured requirements, marks what it doesn’t know, and asks only the
                questions that matter. Start from an example or write your own.
              </p>
              {editable && state.ai.analystAvailable ? (
                <div className="mt-4 flex flex-col items-start gap-2">
                  {STARTERS.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setDraft(t);
                        inputRef.current?.focus();
                      }}
                      className="border-line bg-elevated/50 text-fg-2 hover:border-line-strong hover:bg-elevated hover:text-fg rounded-xl border px-3 py-2 text-left text-[13px] transition-colors"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            state.messages.map((m) => (
              <MessageBubble
                key={m.id}
                m={m}
                revealFrom={reveal?.id === m.id ? reveal.from : null}
                onGrow={followAnswer}
              />
            ))
          )}
          {live ? (
            <>
              {live.user ? (
                <div className="flex justify-end">
                  <div className={USER_BUBBLE}>
                    <div dir="auto">{live.user}</div>
                  </div>
                </div>
              ) : null}
              <LiveAnswer text={live.text} shownRef={liveShown} onGrow={followAnswer} />
            </>
          ) : null}
        </div>

        {state.openQuestions.length ? (
          <div className="border-line bg-warning-bg/60 max-h-40 overflow-y-auto border-t px-4 py-3 sm:px-5">
            <p className="text-fg flex items-center gap-1.5 text-xs font-semibold">
              <CircleHelp size={14} className="text-warning" aria-hidden /> Atlas needs to know
            </p>
            <ol className="mt-1.5 space-y-1.5">
              {state.openQuestions.map((q) => (
                <li key={q.id} className="text-fg-2 flex flex-col gap-0.5 text-[13px] sm:flex-row sm:gap-2">
                  <span
                    className="text-fg bg-elevated/70 border-line shrink-0 self-start rounded-md border px-1.5 py-px text-xs font-medium"
                    title={q.field}
                  >
                    {fieldLabel(q.field)}
                  </span>
                  <span>{q.question}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <div className="border-line border-t p-3 sm:p-4">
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
              <div className="border-control bg-surface focus-within:border-focus flex items-end gap-2 rounded-2xl border p-2 transition-shadow focus-within:shadow-[0_0_0_3px_var(--atlas-focus-halo)]">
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
                  className="field-sizing-content max-h-48 min-h-12 resize-none overflow-y-auto border-0 bg-transparent text-base shadow-none hover:border-0 focus-visible:shadow-none sm:text-sm"
                  maxLength={MAX_MESSAGE}
                />
                {sending ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="size-10 shrink-0 rounded-xl sm:size-9"
                    aria-label="Stop"
                    title="Stop (Esc)"
                    onClick={stop}
                  >
                    <Square aria-hidden fill="currentColor" className="size-3" />
                  </Button>
                ) : (
                  <Button
                    type="submit"
                    variant="primary"
                    size="icon"
                    className="size-10 shrink-0 rounded-xl sm:size-9"
                    aria-label="Send"
                    disabled={!draft.trim() || !state.ai.analystAvailable}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                )}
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
                    {draft.length >= MAX_MESSAGE ? " – limit reached, shorten or split your message" : ""}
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
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
          <div className="min-w-0">
            <h3 className="text-base font-semibold">Requirements</h3>
            <p className="text-fg-2 text-[13px]">
              {confirmed} of 8 critical requirements confirmed – {state.progress}%
            </p>
          </div>
          {state.missing.length === 0 ? (
            <ButtonLink href={`/w/${org}/projects/${project}/architecture`} variant="primary" size="sm">
              Continue to architecture <ArrowRight className="atlas-btn-nudge" aria-hidden />
            </ButtonLink>
          ) : (
            <span className="text-fg-muted font-mono text-[11px]">atlas.requirements/v0</span>
          )}
        </div>
        <div
          className="bg-elevated mt-3 h-1.5 overflow-hidden rounded-full"
          role="progressbar"
          aria-label="Requirements confirmed"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={state.progress}
        >
          <div
            className="bg-brand h-full rounded-full transition-[width] duration-500"
            style={{ width: `${state.progress}%` }}
          />
        </div>
        <div className="mt-4 space-y-3">
          {SECTIONS.map((section) => {
            const fields = REQUIREMENT_FIELDS.filter((f) => f.section === section.id);
            const done = fields.filter((f) => {
              const st = tracked(state.ir, f.path).provenance.state;
              return st === "specified" || st === "approved";
            }).length;
            return (
              <div
                key={section.id}
                className="border-line bg-surface/40 shadow-card overflow-hidden rounded-xl border"
              >
                <div className="bg-sidebar/60 border-line flex items-center justify-between border-b px-4 py-2">
                  <h4 className="text-fg-muted text-[11px] font-semibold tracking-[0.08em] uppercase">
                    {section.label}
                  </h4>
                  <span className="text-fg-muted text-[11px] tabular-nums">
                    {done} of {fields.length}
                  </span>
                </div>
                {fields.map((f) => (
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
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** A stored message. A just-written answer finishes its reveal here, continuing from what streaming already showed. */
const USER_BUBBLE =
  "bg-brand/10 border-brand/25 text-fg max-w-[88%] rounded-2xl rounded-br-md border px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap";

const STARTERS = [
  "An e-commerce app on AWS for about 50,000 users, highly available and cost-conscious, using containers.",
  "An internal REST API with PostgreSQL for a team of 200, in one region, with a small budget.",
  "A static marketing site with a contact form and a few thousand visits a day.",
];

function AnalystAvatar() {
  return (
    <span
      className="bg-brand/15 text-accent border-brand/25 mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg border"
      aria-hidden
    >
      <SparkIcon size={14} />
    </span>
  );
}

function MessageBubble({
  m,
  revealFrom,
  onGrow,
}: {
  m: Message;
  revealFrom: number | null;
  onGrow: () => void;
}) {
  const isUser = m.role === "user";
  return (
    <div className={cn("flex gap-2.5", isUser ? "justify-end" : "justify-start")}>
      {isUser ? null : <AnalystAvatar />}
      <div
        className={cn(
          isUser
            ? USER_BUBBLE
            : "text-fg max-w-[92%] min-w-0 text-[13.5px] leading-relaxed whitespace-pre-wrap",
        )}
      >
        {/* dir="auto": Arabic and other right-to-left text lays out correctly, mixed with Latin terms. */}
        {revealFrom !== null ? (
          <RevealedText text={m.content} from={revealFrom} onGrow={onGrow} />
        ) : (
          <div dir="auto">{m.content}</div>
        )}
        {m.role === "assistant" && typeof m.meta.provider === "string" ? (
          <p
            className="text-fg-muted mt-2 font-mono text-[11px]"
            title={`${String(m.meta.provider)} / ${String(m.meta.model)}`}
          >
            rev {String(m.meta.revision)}
            {Array.isArray(m.meta.applied)
              ? ` – ${(m.meta.applied as unknown[]).length} field${(m.meta.applied as unknown[]).length === 1 ? "" : "s"} updated`
              : ""}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Text that finishes being revealed. Assistive technology gets the full text at once (visually hidden) instead of
 * hearing it character by character; the animated copy is hidden from it.
 */
function RevealedText({ text, from, onGrow }: { text: string; from: number; onGrow: () => void }) {
  const r = useRevealedText(text, { from });
  useEffect(onGrow, [r.shownLength, onGrow]);
  return (
    <>
      <div dir="auto" aria-hidden className={cn(!r.complete && "atlas-caret")}>
        {r.text}
      </div>
      <span className="sr-only">{text}</span>
    </>
  );
}

/**
 * The answer being written. Before the first words arrive it shows a quiet "thinking" state (a light sweep across
 * the label: no bouncing dots); afterwards the text appears at a steady pace with a soft caret at its end.
 */
function LiveAnswer({
  text,
  shownRef,
  onGrow,
}: {
  text: string;
  shownRef: RefObject<number>;
  onGrow: () => void;
}) {
  const r = useRevealedText(text);
  useEffect(() => {
    shownRef.current = r.shownLength;
    onGrow();
  }, [r.shownLength, shownRef, onGrow]);
  if (!text) {
    return (
      <div role="status" className="text-fg-muted flex items-center gap-2.5 text-[13px]">
        <AnalystAvatar />
        <span className="atlas-shimmer">Atlas is thinking</span>
      </div>
    );
  }
  return (
    <div className="flex justify-start gap-2.5" aria-live="off" aria-busy="true">
      <AnalystAvatar />
      <div className="text-fg max-w-[92%] min-w-0 text-[13.5px] leading-relaxed whitespace-pre-wrap">
        <div dir="auto" className="atlas-caret">
          {r.text}
        </div>
      </div>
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
      className="border-line group hover:bg-hover/40 border-b px-3 py-2.5 transition-colors last:border-b-0 sm:px-4"
      data-path={field.path}
    >
      <div className="flex min-h-8 items-center gap-2 sm:gap-3">
        <span className="text-fg-2 w-28 shrink-0 text-[13px] leading-tight sm:w-36">{field.label}</span>
        {editing ? (
          <form onSubmit={save} className="flex flex-1 items-center gap-1.5">
            {field.values && field.kind === "enum" ? (
              <Select
                aria-label={field.label}
                size="sm"
                className="flex-1"
                value={text}
                onValueChange={setText}
                options={[
                  { value: "", label: "Choose…" },
                  ...field.values.map((v) => ({ value: v, label: v.replace(/_/g, " ") })),
                ]}
              />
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
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  "inline-block max-w-full truncate rounded-md px-2 py-0.5 align-middle font-mono text-xs",
                  t.value === undefined ? "text-fg-muted" : "bg-elevated text-fg",
                )}
              >
                {formatValue(t.value)}
                {field.unit && t.value !== undefined ? ` ${field.unit}` : ""}
              </span>
            </span>
            <span className="flex shrink-0 sm:w-[8.75rem]">
              <StatusBadge status={s.status} className="!px-1.5 sm:!px-2.5">
                <span className="sr-only sm:not-sr-only">{s.label}</span>
              </StatusBadge>
            </span>
            {editable ? (
              <span className="flex w-[4.75rem] shrink-0 justify-end gap-0.5 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                {reviewable ? (
                  <>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-6 [&_svg]:size-3.5"
                      aria-label={`Approve ${field.label}`}
                      disabled={busy}
                      onClick={() => void onDecide({ action: "approve", path: field.path })}
                    >
                      <Check aria-hidden />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-6 [&_svg]:size-3.5"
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
                    className="size-6 [&_svg]:size-3.5"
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
