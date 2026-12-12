"use client";

import { ArrowUp, Check, LoaderCircle, Pencil, Square, X } from "lucide-react";
import Link from "next/link";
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
import { StatusIcon, type Status } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Alert, Input, Textarea } from "@/components/ui/primitives";
import { cn } from "@/lib/cn";
import { ApiError, formatValue, requirementsApi, tracked, type Message, type RequirementsState } from "./api";
import { useRevealedText } from "./use-revealed-text";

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
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* Conversation */}
      <section
        aria-label="Conversation with the requirements analyst"
        className="border-line flex min-h-[28rem] flex-col self-start rounded-lg border xl:sticky xl:top-6 xl:max-h-[calc(100dvh-3rem)]"
      >
        <header className="border-line flex items-center justify-between gap-3 border-b px-4 py-3">
          <div className="flex items-center gap-2 text-[13px] font-medium">
            <SparkIcon size={16} className="text-accent" />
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
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="max-h-[32rem] min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 xl:max-h-none"
        >
          {state.messages.length === 0 && !live ? (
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
                  <div className="bg-elevated text-fg max-w-[85%] rounded-lg px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap">
                    <div dir="auto">{live.user}</div>
                  </div>
                </div>
              ) : null}
              <LiveAnswer text={live.text} shownRef={liveShown} onGrow={followAnswer} />
            </>
          ) : null}
        </div>

        {state.openQuestions.length ? (
          <div className="border-line border-t px-4 py-3">
            <p className="text-fg-muted text-xs font-medium">Atlas needs to know</p>
            <ol className="mt-1.5 space-y-1">
              {state.openQuestions.map((q) => (
                <li key={q.id} className="text-fg-2 flex flex-col gap-0.5 text-[13px] sm:flex-row sm:gap-2">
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
                {sending ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="size-11 sm:size-8"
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
                    className="size-11 sm:size-8"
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
        <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
          <div>
            <h3 className="text-base font-semibold">Requirements</h3>
            <p className="text-fg-2 text-[13px]">
              {confirmed} of 8 critical requirements confirmed – {state.progress}%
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

/** A stored message. A just-written answer finishes its reveal here, continuing from what streaming already showed. */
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
    <div className={cn("flex", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[85%] rounded-lg px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap",
          isUser ? "bg-elevated text-fg" : "border-line text-fg-2 border",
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
            className="text-fg-muted mt-1.5 font-mono text-[11px]"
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
      <div role="status" className="text-fg-muted flex items-center gap-2 text-[13px]">
        <SparkIcon size={16} className="text-accent animate-pulse" />
        <span className="atlas-shimmer">Atlas is thinking</span>
      </div>
    );
  }
  return (
    <div className="flex justify-start" aria-live="off" aria-busy="true">
      <div className="border-line text-fg-2 max-w-[85%] rounded-lg border px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap">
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
              <StatusIcon status={s.status} />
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
