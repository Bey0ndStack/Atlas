import { SseParser } from "@/lib/sse";

/** Client for the NestJS requirements API, reached through the web origin's /api/v1 proxy (ADR-0012). */
export type Tracked = {
  value?: unknown;
  provenance: { state: string; rationale?: string; source: { kind: string } };
};
export type Question = { id: string; field: string; question: string };
export type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
  meta: Record<string, unknown>;
  createdAt: string;
};
export type RequirementsState = {
  project: { slug: string; name: string; archived: boolean };
  ai: { analystAvailable: boolean };
  messages: Message[];
  ir: Record<string, unknown> & { revision: number };
  revision: number;
  missing: { path: string; question: string }[];
  openQuestions: Question[];
  progress: number;
};

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly reasons?: string[],
  ) {
    super(message);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "content-type": "application/json", ...init?.headers },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof body?.message === "string"
        ? body.message
        : res.status === 404
          ? "Not found."
          : "The Atlas API is unavailable. Try again in a moment.";
    throw new ApiError(res.status, msg, body?.code);
  }
  return body as T;
}

/** What the stream's `done` event carries: the stored answer plus the new requirements state. */
export type StreamResult = Omit<RequirementsState, "project" | "ai" | "messages"> & {
  message: Message;
  applied: { path: string }[];
  skipped: { path: string; reason: string }[];
};

export type StreamOptions = {
  /** New reply text as it is written. Display-only: the stored reply arrives with `done`. */
  onDelta: (text: string) => void;
  /** Aborting stops the model call on the server; the user's message stays saved. */
  signal?: AbortSignal;
};

/**
 * POSTs and reads a Server-Sent Events answer. Failures before the first event are ordinary JSON errors (same as
 * `call`); a failure after streaming began arrives as an `error` event. A connection that ends without `done` is an
 * error too, never a silent success.
 */
async function stream(url: string, body: string, { onDelta, signal }: StreamOptions): Promise<StreamResult> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "text/event-stream" },
    body,
    signal,
  });
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw new ApiError(
      res.status,
      typeof err?.message === "string" ? err.message : "The Atlas API is unavailable. Try again in a moment.",
      err?.code,
    );
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  const parser = new SseParser();
  let result: StreamResult | undefined;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const ev of parser.push(decoder.decode(value, { stream: true }))) {
      const data = ev.data ? (JSON.parse(ev.data) as Record<string, unknown>) : {};
      if (ev.event === "delta" && typeof data.text === "string") onDelta(data.text);
      else if (ev.event === "done") result = data as unknown as StreamResult;
      else if (ev.event === "error")
        throw new ApiError(
          typeof data.status === "number" ? data.status : 500,
          typeof data.message === "string"
            ? data.message
            : "Something went wrong. Your message is saved; try again.",
          typeof data.code === "string" ? data.code : undefined,
        );
    }
  }
  if (!result)
    throw new ApiError(
      502,
      "The connection was interrupted before the answer was complete. Your message is saved; retry to continue.",
      "ai_unavailable",
    );
  return result;
}

export const requirementsApi = (org: string, project: string) => {
  const base = `/api/v1/orgs/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/requirements`;
  return {
    state: () => call<RequirementsState>(base),
    send: (content: string) =>
      call<RequirementsState>(`${base}/messages`, { method: "POST", body: JSON.stringify({ content }) }),
    /** Like `send`, but the reply is streamed as it is written. */
    sendStream: (content: string, opts: StreamOptions) =>
      stream(`${base}/messages/stream`, JSON.stringify({ content }), opts),
    /** Like `retry`, but streamed. */
    retryStream: (opts: StreamOptions) => stream(`${base}/messages/retry/stream`, "{}", opts),
    /** Re-runs the analyst on the latest unanswered message; the server stores no duplicate. */
    retry: () => call<RequirementsState>(`${base}/messages/retry`, { method: "POST", body: "{}" }),
    decide: (d: { action: "set" | "approve" | "reject" | "clear"; path: string; value?: unknown }) =>
      call<RequirementsState>(`${base}/decisions`, { method: "POST", body: JSON.stringify(d) }),
  };
};

export function tracked(ir: RequirementsState["ir"], path: string): Tracked {
  const [a, b] = path.split(".") as [string, string];
  return (ir as Record<string, Record<string, Tracked>>)[a]![b]!;
}

export function formatValue(v: unknown): string {
  if (v === undefined || v === null) return "—";
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "number") return v.toLocaleString("en");
  return String(v).replace(/_/g, " ");
}
