import { CircleArrowDown, Info, OctagonAlert, TriangleAlert, CircleAlert } from "lucide-react";
import type { Finding } from "@atlas/domain";
import { StatusIcon } from "@/components/ui/badges";
import { SEVERITY_STATUS } from "./severity";

const ICON = {
  critical: OctagonAlert,
  high: TriangleAlert,
  medium: CircleAlert,
  low: CircleArrowDown,
  info: Info,
} as const;

/** Severity is shown as a distinct shape plus a label, never as color alone. */
export function SeverityIcon({
  severity,
  size,
  className,
}: {
  severity: Finding["severity"];
  size?: number;
  className?: string;
}) {
  return (
    <StatusIcon status={SEVERITY_STATUS[severity]} icon={ICON[severity]} size={size} className={className} />
  );
}
