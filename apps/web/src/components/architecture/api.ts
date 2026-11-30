/** Client for the NestJS architecture API (ADR-0012). Business rules live in the API and @atlas/domain. */
import type {
  AlternativeScore,
  AlternativeSummary,
  ArchitectureEdit,
  ArchitectureIR,
  ArchitectureDiff,
  DrawioImportSummary,
  Finding,
  Layer,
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
      architects?: {
        provider: string;
        model: string;
        recommendation: { pattern: string; reason: string };
        alternatives: { pattern: string; overview: string; confidence: number }[];
      }[];
      architectDisagreement?: { patterns: string[] };
      architectFailures?: { provider: string; outcome: string; detail?: string }[];
      panelNote?: string;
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
  approval: { version: number; stale: boolean; reasons: string[] } | null;
  versions: VersionListItem[];
};

export type ValidationContext = {
  requirements?: {
    availability?: "best_effort" | "high" | "mission_critical";
    exposure?: "internet_facing" | "internal_only" | "mixed";
    classification?: "public" | "internal" | "confidential" | "regulated";
  };
  disabledRules?: string[];
};

export type VersionDetail = VersionListItem & {
  validationContext: ValidationContext;
  storedFindingsStale: boolean;
  ir: ArchitectureIR;
  findings: Finding[];
  generatable: boolean;
  requirementsRevision: number;
  summary: Partial<AlternativeSummary> & { import?: DrawioImportSummary };
};
export type EditResult = { version: number; findings: Finding[]; generatable: boolean };
export type ImportResult = EditResult & { summary: DrawioImportSummary };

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

export async function call<T>(url: string, init?: RequestInit): Promise<T> {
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
    throw new ApiError(res.status, msg, body?.code, Array.isArray(body?.reasons) ? body.reasons : undefined);
  }
  return body as T;
}

export const json = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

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
    restore: (v: number, rationale = "") =>
      call<EditResult>(`${a}/versions/${v}/restore`, json({ rationale })),
    combine: (body: { base: number; donor: number; take: Layer[]; rationale?: string }) =>
      call<EditResult>(`${a}/combine`, json(body)),
    importDrawio: (fileName: string, xml: string) =>
      call<ImportResult>(`${a}/import`, json({ fileName, xml })),
    compare: (from: number, to: number) =>
      call<{ from: number; to: number; diff: ArchitectureDiff }>(`${a}/compare/${from}/${to}`),
    approve: (v: number, rationale = "") =>
      call<ArchitectureOverview>(`${a}/versions/${v}/approve`, json({ rationale })),
    decisions: () => call<{ decisions: Decision[] }>(`${a}/decisions`),
    comment: (id: string, body: string) => call(`${a}/decisions/${id}/comments`, json({ body })),
  };
};
