import {
  Building2,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  LoaderCircle,
  OctagonAlert,
  Sprout,
  TriangleAlert,
  Users,
  Zap,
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

const CHIP: Record<Status, string> = {
  success: "border-success/25 bg-success-bg",
  danger: "border-danger/25 bg-danger-bg",
  warning: "border-warning/25 bg-warning-bg",
  idle: "border-line bg-elevated/60",
};

/**
 * E – status chip: a soft tinted pill with the status shape in front. The tint is a hint; the shape and the word
 * carry the meaning. Used for every state shown in lists and headers.
 */
export function StatusBadge({
  status,
  live,
  icon,
  children,
  className,
}: {
  status: Status;
  live?: boolean;
  icon?: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "text-fg-2 inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-xs leading-none font-medium whitespace-nowrap",
        CHIP[status],
        status === "idle" && "text-fg-muted",
        className,
      )}
    >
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

const PLAN_ICON: Record<string, LucideIcon> = {
  community: Sprout,
  pro: Zap,
  team: Users,
  enterprise: Building2,
};

/**
 * D – plan chip: a small pill with the plan's icon in a tinted tile. Community, Pro and Team use the accent tint;
 * Enterprise is inverted (light on dark, dark on light) so it reads as the top tier without another color.
 */
export function TierBadge({ planKey, name }: { planKey: string; name: string }) {
  const Icon = PLAN_ICON[planKey] ?? Sprout;
  const top = planKey === "enterprise";
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 rounded-full border py-0 pr-2.5 pl-1 text-xs leading-none font-medium whitespace-nowrap",
        top ? "bg-fg text-bg border-transparent" : "border-brand/30 bg-brand/10 text-accent",
      )}
    >
      <span className={cn("grid size-4 place-items-center rounded-full", top ? "bg-bg/15" : "bg-brand/20")}>
        <Icon size={11} aria-hidden />
      </span>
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
