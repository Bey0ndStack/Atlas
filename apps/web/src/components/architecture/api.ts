/** Client for the NestJS architecture API (ADR-0012). Business rules live in the API and @atlas/domain. */
import type {
  AlternativeScore,
  AlternativeSummary,
  ArchitectureEdit,
  ArchitectureIR,
  Finding,
  Priorities,
} from "@atlas/domain";
import { ApiError } from "../requirements/api";

export { ApiError };

export type VersionStatus = "proposed" | "selected" | "rejected" | "draft" | "approved" | "superseded";

export type Alternative = {
  version: number;
  label: string;
  status: VersionStatus;
  source: string;
  pattern: string;
  rank: number | null;
  summary: AlternativeSummary;
  score: AlternativeScore;
  findings: Finding[];
  createdAt: string;
};

export type VersionListItem = {
  version: number;
  label: string;
  status: VersionStatus;
  source: string;
  pattern: string;
  parentVersion: number | null;
  findingCount: number;
  createdAt: string;
};

export type ArchitectureOverview = {
  project: { slug: string; stage: string; archived: boolean };
  requirements: {
    latestRevision: number;
    approvedRevision: number | null;
    missing: string[];
    stale: boolean;
  };
  ai: { architectAvailable: boolean; reviewerAvailable: boolean };
  set: {
    id: string;
    requirementsRevision: number;
    priorities: Priorities;
    status: string;
    agentReport: {
      narrative?: "ai" | "rules";
      excludedRejected?: string[];
      architect?: { provider: string; model: string; recommendation: { pattern: string; reason: string } };
      review?: {
        provider?: string;
        model?: string;
        disagreements?: string[];
        reviews?: {
          pattern: string;
          concerns: { severity: string; text: string }[];
          agreesWithRecommendation: boolean;
        }[];
        skipped?: string;
        error?: string;
      };
      architectError?: string;
    };
    createdAt: string;
  } | null;
  alternatives: Alternative[];
  working: { version: number; status: VersionStatus; label: string } | null;
  versions: VersionListItem[];
};

export type VersionDetail = VersionListItem & {
  ir: ArchitectureIR;
  findings: Finding[];
  generatable: boolean;
};

export type Decision = {
  id: string;
  kind: string;
  version: number | null;
  rationale: string;
  details: Record<string, unknown>;
  createdAt: string;
  actorName: string | null;
  comments: { id: string; body: string; createdAt: string; authorName: string | null }[];
};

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
          : res.status === 403
            ? "You don’t have permission to do that."
            : "The Atlas API is unavailable. Try again in a moment.";
    throw new ApiError(res.status, msg, body?.code);
  }
  return body as T;
}

const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

export const architectureApi = (org: string, project: string) => {
  const root = `/api/v1/orgs/${encodeURIComponent(org)}/projects/${encodeURIComponent(project)}`;
  const a = `${root}/architecture`;
  return {
    overview: () => call<ArchitectureOverview>(a),
    approveRequirements: () =>
      call<{ approvedRequirementsRevision: number }>(`${root}/requirements/approve`, json({})),
    generate: (priorities: Priorities = {}) =>
      call<ArchitectureOverview>(`${a}/alternatives`, json({ priorities })),
    rescore: (priorities: Priorities) => call<ArchitectureOverview>(`${a}/rescore`, json({ priorities })),
    decide: (v: number, action: "select" | "reject" | "reconsider", rationale = "") =>
      call<ArchitectureOverview>(`${a}/versions/${v}/decisions`, json({ action, rationale })),
    version: (v: number) => call<VersionDetail>(`${a}/versions/${v}`),
    edit: (v: number, edits: ArchitectureEdit[], rationale = "") =>
      call<{ version: number; findings: Finding[]; generatable: boolean }>(
        `${a}/versions/${v}/edits`,
        json({ edits, rationale }),
      ),
    approve: (v: number, rationale = "") =>
      call<ArchitectureOverview>(`${a}/versions/${v}/approve`, json({ rationale })),
    decisions: () => call<{ decisions: Decision[] }>(`${a}/decisions`),
    comment: (id: string, body: string) => call(`${a}/decisions/${id}/comments`, json({ body })),
  };
};
