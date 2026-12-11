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

export const requirementsApi = (org: string, project: string) => {
  const base = `/api/v1/orgs/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}/requirements`;
  return {
    state: () => call<RequirementsState>(base),
    send: (content: string) =>
      call<RequirementsState>(`${base}/messages`, { method: "POST", body: JSON.stringify({ content }) }),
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
