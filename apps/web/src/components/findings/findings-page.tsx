"use client";

import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Alert, EmptyState, Mono, SkeletonRows } from "@/components/ui/primitives";
import {
  ApiError,
  architectureApi,
  type ArchitectureOverview,
  type VersionDetail,
} from "../architecture/api";
import { FindingsExplorer } from "./findings-explorer";

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const REQ_LABEL: Record<string, string> = {
  availability: "Availability",
  exposure: "Public exposure",
  classification: "Data classification",
};

export function FindingsPage({
  org,
  project,
  canEdit,
  requested,
}: {
  org: string;
  project: string;
  canEdit: boolean;
  requested: number | null;
}) {
  const api = useRef(architectureApi(org, project)).current;
  const [overview, setOverview] = useState<ArchitectureOverview | null>(null);
  const [detail, setDetail] = useState<VersionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(
    async (v?: number | null) => {
      try {
        const o = await api.overview();
        setOverview(o);
        const target = v ?? o.working?.version ?? o.versions[0]?.version ?? null;
        setDetail(target === null ? null : await api.version(target));
        setError(null);
      } catch (e) {
        setError(message(e, "Could not load findings."));
      }
    },
    [api],
  );
  useEffect(() => {
    void load(requested);
  }, [load, requested]);

  if (error)
    return (
      <Alert
        tone="danger"
        title="Findings are unavailable"
        action={
          <Button size="sm" onClick={() => void load(requested)}>
            Retry
          </Button>
        }
      >
        {error}
      </Alert>
    );
  if (!overview) return <SkeletonRows rows={6} label="Loading findings" />;
  if (!detail)
    return (
      <EmptyState
        icon={<ShieldCheck />}
        title="No architecture to validate yet"
        description="Findings appear once you select an alternative or import a diagram."
        action={
          <Link
            className="text-fg underline underline-offset-4"
            href={`/w/${org}/projects/${project}/architecture`}
          >
            Go to alternatives
          </Link>
        }
      />
    );

  const names = new Map(detail.ir.resources.map((r) => [r.id, r.name]));
  const editable = canEdit && !overview.project.archived && detail.status !== "rejected";
  const facts = Object.entries(detail.validationContext.requirements ?? {}).filter(([, v]) => v);
  const overrideEdit = async (ops: Parameters<typeof api.edit>[1], ok: string) => {
    const r = await api.edit(detail.version, ops, ok);
    window.history.replaceState(null, "", `?v=${r.version}`);
    await load(r.version);
    setNotice(`${ok} Saved as v${r.version}; v${detail.version} is unchanged.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-base font-semibold">
          {detail.label} <Mono>v{detail.version}</Mono>
        </h2>
        <StatusBadge
          status={
            detail.status === "approved" ? "success" : detail.status === "rejected" ? "danger" : "warning"
          }
        >
          {detail.status}
        </StatusBadge>
        <Link
          href={`/w/${org}/projects/${project}/design?v=${detail.version}`}
          className="text-fg-2 hover:text-fg text-[13px] underline underline-offset-4"
        >
          Open in the designer
        </Link>
        <span className="text-fg-muted ml-auto text-xs">
          Validated now against{" "}
          {facts.length
            ? facts.map(([k, v]) => `${REQ_LABEL[k]}: ${String(v).replace(/_/g, " ")}`).join(" · ")
            : "no decided requirements"}
          {detail.validationContext.disabledRules?.length
            ? ` · disabled rules: ${detail.validationContext.disabledRules.join(", ")}`
            : ""}
        </span>
      </div>
      {detail.storedFindingsStale ? (
        <Alert tone="warning" title="Findings changed since this version was saved">
          Rules, rule settings or requirements changed. The list below is the current result; the findings
          stored at save time are out of date.
        </Alert>
      ) : null}
      {overview.approval?.stale ? (
        <Alert tone="warning" title={`Approval of v${overview.approval.version} is out of date`}>
          {overview.approval.reasons.join(" ")}
        </Alert>
      ) : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      <FindingsExplorer
        org={org}
        findings={detail.findings}
        resourceName={(id) => names.get(id)}
        resourceKind={(id) => detail.ir.resources.find((r) => r.id === id)?.kind}
        resourceHref={(id) =>
          `/w/${org}/projects/${project}/design?v=${detail.version}&focus=${encodeURIComponent(id)}`
        }
        editable={editable}
        onOverride={(findingId, reason) =>
          overrideEdit([{ op: "override_finding", findingId, reason }], "Override recorded.")
        }
        onRevoke={(findingId) => overrideEdit([{ op: "revoke_override", findingId }], "Override revoked.")}
      />
    </div>
  );
}
