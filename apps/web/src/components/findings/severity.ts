import type { Finding } from "@atlas/domain";
import type { Status } from "@/components/ui/badges";

/** Severity vocabulary shared by findings and rules. Severity is always shown as a label plus a dot, never color alone. */
export const SEVERITIES: Finding["severity"][] = ["critical", "high", "medium", "low", "info"];
export const SEVERITY_LABEL: Record<Finding["severity"], string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Informational",
};
export const SEVERITY_STATUS: Record<Finding["severity"], Status> = {
  critical: "danger",
  high: "danger",
  medium: "warning",
  low: "idle",
  info: "idle",
};
