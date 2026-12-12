import {
  Building2,
  Circle,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Diamond,
  LoaderCircle,
  OctagonAlert,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Spec §4. All badges are monochrome; only status icons carry color, and never without a shape. */
const base =
  "inline-flex h-[22px] items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-xs font-medium leading-none whitespace-nowrap text-fg-2";

export type Status = "success" | "danger" | "warning" | "idle";

const TONE: Record<Status, string> = {
  success: "text-success",
  danger: "text-danger",
  warning: "text-warning",
  idle: "text-fg-muted",
};

/** The shape says what the status is even without color (WCAG 1.4.1); the tone only reinforces it. */
const SHAPE: Record<Status, LucideIcon> = {
  success: CircleCheck,
  danger: OctagonAlert,
  warning: TriangleAlert,
  idle: CircleDashed,
};

/**
 * Status icon: replaces the old colored dot. Pass `icon` when a more specific shape reads better
 * (a clock for "queued", a bell for "needs review"); `live` shows a spinner for work in progress.
 */
export function StatusIcon({
  status,
  live,
  icon,
  size = 14,
  className,
}: {
  status: Status;
  live?: boolean;
  icon?: LucideIcon;
  size?: number;
  className?: string;
}) {
  const Icon = live ? LoaderCircle : (icon ?? SHAPE[status]);
  return (
    <Icon
      size={size}
      strokeWidth={2}
      aria-hidden
      className={cn("shrink-0", TONE[status], live && "animate-spin", className)}
    />
  );
}

/** E – status indicator: the only badge where color carries meaning. */
export function StatusBadge({
  status,
  live,
  icon,
  children,
}: {
  status: Status;
  live?: boolean;
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <span className={cn(base, status === "idle" && "text-fg-muted")}>
      <StatusIcon status={status} live={live} icon={icon} size={13} />
      {children}
    </span>
  );
}

/** A – split key/value (project header). */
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

/** C – demo / sandbox data: dashed border, mono label, amber icon ("not real data" is a real status). */
export function DemoBadge() {
  return (
    <span className={cn(base, "border-dashed font-mono font-normal")}>
      <StatusIcon status="warning" icon={CircleAlert} size={13} />
      demo data
    </span>
  );
}

/** D – plan tier: contrast rises with tier, no color. */
export function TierBadge({ planKey, name }: { planKey: string; name: string }) {
  if (planKey === "enterprise") {
    return (
      <span className={cn(base, "bg-fg text-bg border-transparent")}>
        <Building2 size={13} aria-hidden />
        {name}
      </span>
    );
  }
  if (planKey === "pro" || planKey === "team") {
    return (
      <span className={cn(base, "bg-elevated border-line-strong text-fg")}>
        <Diamond size={13} aria-hidden />
        {name}
      </span>
    );
  }
  return (
    <span className={cn(base, "bg-transparent")}>
      <Circle size={13} className="text-fg-muted" aria-hidden />
      {name}
    </span>
  );
}

/** B – plain/icon badge. */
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
