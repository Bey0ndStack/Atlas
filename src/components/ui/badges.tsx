import { IconBuilding, IconCircle, IconDiamond } from "@tabler/icons-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Spec §4. All badges are monochrome; only status dots carry color. */
const base =
  "inline-flex h-[22px] items-center gap-1.5 rounded border border-line bg-surface px-2 text-xs font-medium leading-none whitespace-nowrap text-fg-2";

export type Status = "success" | "danger" | "warning" | "idle";

const DOT: Record<Status, string> = {
  success: "bg-success",
  danger: "bg-danger",
  warning: "bg-warning",
  idle: "bg-fg-muted",
};

export function StatusDot({
  status,
  live,
  className,
}: {
  status: Status;
  live?: boolean;
  className?: string;
}) {
  return <span className={cn("atlas-dot", DOT[status], live && "live", className)} aria-hidden />;
}

/** E · status indicator — the only badge where color carries meaning. */
export function StatusBadge({
  status,
  live,
  children,
}: {
  status: Status;
  live?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={cn(base, status === "idle" && "text-fg-muted")}>
      <StatusDot status={status} live={live} />
      {children}
    </span>
  );
}

/** A · split key/value (project header). */
export function KeyValueBadge({
  k,
  children,
  className,
}: {
  k: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn(base, "overflow-hidden px-0", className)}>
      <span className="bg-elevated border-line text-fg-muted flex h-full items-center border-r px-[7px] font-mono font-normal">
        {k}
      </span>
      <span className="text-fg px-2">{children}</span>
    </span>
  );
}

/** C · demo / sandbox data: dashed border, mono label, amber dot ("not real data" is a real status). */
export function DemoBadge() {
  return (
    <span className={cn(base, "border-dashed font-mono font-normal")}>
      <StatusDot status="warning" />
      demo data
    </span>
  );
}

/** D · plan tier: contrast rises with tier, no color. */
export function TierBadge({ planKey, name }: { planKey: string; name: string }) {
  if (planKey === "enterprise") {
    return (
      <span className={cn(base, "bg-btn text-btn-fg border-transparent")}>
        <IconBuilding size={13} aria-hidden />
        {name}
      </span>
    );
  }
  if (planKey === "pro" || planKey === "team") {
    return (
      <span className={cn(base, "bg-elevated border-line-strong text-fg")}>
        <IconDiamond size={13} aria-hidden />
        {name}
      </span>
    );
  }
  return (
    <span className={cn(base, "bg-transparent")}>
      <IconCircle size={13} className="text-fg-muted" aria-hidden />
      {name}
    </span>
  );
}

/** B · plain/icon badge. */
export function Badge({
  icon,
  children,
  className,
}: {
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn(base, "[&_svg]:text-fg-muted [&_svg]:size-[13px]", className)}>
      {icon}
      {children}
    </span>
  );
}
