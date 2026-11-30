/**
 * The editable requirement fields of Requirements IR v0, with UI labels and the allowed values the analyst
 * agent is told about. Paths are dotted locations in RequirementsIR (see docs/REQUIREMENTS_IR.md).
 */
export type FieldKind =
  "text" | "enum" | "enum_list" | "integer" | "number" | "region_list" | "text_list" | "literal";

export type RequirementField = {
  path: string;
  section: "workload" | "cloud" | "traffic" | "availability" | "data" | "security" | "budget" | "preferences";
  label: string;
  kind: FieldKind;
  values?: readonly string[];
  unit?: string;
};

export const REQUIREMENT_FIELDS: readonly RequirementField[] = [
  { path: "workload.summary", section: "workload", label: "Summary", kind: "text" },
  {
    path: "workload.type",
    section: "workload",
    label: "Workload type",
    kind: "enum",
    values: ["web_application", "api", "data_pipeline", "batch", "static_site", "event_driven", "other"],
  },
  { path: "cloud.provider", section: "cloud", label: "Cloud provider", kind: "literal", values: ["aws"] },
  { path: "cloud.regions", section: "cloud", label: "AWS regions", kind: "region_list" },
  { path: "traffic.expectedUsers", section: "traffic", label: "Expected users", kind: "integer" },
  {
    path: "traffic.peakRequestsPerSecond",
    section: "traffic",
    label: "Peak requests / second",
    kind: "number",
  },
  {
    path: "traffic.pattern",
    section: "traffic",
    label: "Traffic pattern",
    kind: "enum",
    values: ["steady", "daily_peaks", "spiky", "seasonal", "unknown_pattern"],
  },
  {
    path: "availability.target",
    section: "availability",
    label: "Availability target",
    kind: "enum",
    values: ["best_effort", "high", "mission_critical"],
  },
  {
    path: "availability.rtoMinutes",
    section: "availability",
    label: "Recovery time objective",
    kind: "integer",
    unit: "min",
  },
  {
    path: "availability.rpoMinutes",
    section: "availability",
    label: "Recovery point objective",
    kind: "integer",
    unit: "min",
  },
  {
    path: "data.stores",
    section: "data",
    label: "Data stores",
    kind: "enum_list",
    values: ["relational", "key_value", "document", "object", "search", "cache"],
  },
  {
    path: "data.classification",
    section: "data",
    label: "Data classification",
    kind: "enum",
    values: ["public", "internal", "confidential", "regulated"],
  },
  { path: "security.compliance", section: "security", label: "Compliance", kind: "text_list" },
  {
    path: "security.publicExposure",
    section: "security",
    label: "Public exposure",
    kind: "enum",
    values: ["internet_facing", "internal_only", "mixed"],
  },
  {
    path: "budget.monthlyUsdMax",
    section: "budget",
    label: "Monthly budget ceiling",
    kind: "number",
    unit: "USD",
  },
  {
    path: "budget.priority",
    section: "budget",
    label: "Cost priority",
    kind: "enum",
    values: ["minimize_cost", "balanced", "maximize_resilience"],
  },
  {
    path: "preferences.compute",
    section: "preferences",
    label: "Compute preference",
    kind: "enum",
    values: ["containers", "serverless", "virtual_machines", "no_preference"],
  },
  {
    path: "preferences.teamOpsMaturity",
    section: "preferences",
    label: "Team ops maturity",
    kind: "enum",
    values: ["low", "medium", "high"],
  },
  {
    path: "preferences.iac",
    section: "preferences",
    label: "Infrastructure as Code",
    kind: "literal",
    values: ["terraform"],
  },
];

export const REQUIREMENT_PATHS = REQUIREMENT_FIELDS.map((f) => f.path) as [string, ...string[]];

export function fieldFor(path: string): RequirementField | undefined {
  return REQUIREMENT_FIELDS.find((f) => f.path === path);
}
