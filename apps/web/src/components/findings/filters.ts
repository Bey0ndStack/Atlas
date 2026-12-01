import type { Finding } from "@atlas/domain";

export type FindingStatus = "open" | "overridden" | "stale_override" | "advisory";

/** Where a finding stands for approval: blocking, overridden (current or out of date) or advisory. */
export function statusOf(f: Finding): FindingStatus {
  if (f.override?.state === "active") return "overridden";
  if (f.override?.state === "stale") return "stale_override";
  return f.blocking ? "open" : "advisory";
}

export type FindingFilter = {
  severity?: ReadonlySet<Finding["severity"]>;
  category?: string;
  rule?: string;
  resource?: string;
  blocking?: "" | "blocking" | "non_blocking";
  status?: "" | FindingStatus;
  query?: string;
};

/** Presentation filter only: it narrows what is listed and never changes a finding or its blocking state. */
export function filterFindings(findings: readonly Finding[], f: FindingFilter): Finding[] {
  const q = f.query?.trim().toLowerCase();
  return findings.filter(
    (x) =>
      (!f.severity?.size || f.severity.has(x.severity)) &&
      (!f.category || x.category === f.category) &&
      (!f.rule || x.ruleId === f.rule) &&
      (!f.resource || x.resourceIds.includes(f.resource)) &&
      (!f.blocking || (f.blocking === "blocking") === x.blocking) &&
      (!f.status || statusOf(x) === f.status) &&
      (!q || `${x.message} ${x.evidence} ${x.ruleId} ${x.resourceIds.join(" ")}`.toLowerCase().includes(q)),
  );
}
