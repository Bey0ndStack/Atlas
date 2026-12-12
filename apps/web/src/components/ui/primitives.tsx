import { CircleCheck, Info, OctagonAlert, TriangleAlert } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { StatusIcon } from "./badges";

/** In-flow panel. Use sparingly — prefer whitespace and dividers (spec §6). */
export function Panel({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("border-line bg-surface rounded-lg border", className)} {...props} />;
}

/** Section with a restrained heading and optional description/action, separated by whitespace. */
export function Section({
  title,
  description,
  action,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {description ? <p className="text-fg-2 mt-0.5">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Divider({ className }: { className?: string }) {
  return <hr className={cn("border-line border-t", className)} />;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("text-fg text-[13px] font-medium", className)} {...props} />;
}

const fieldBase =
  "w-full rounded border border-control bg-surface px-3 text-sm text-fg placeholder:text-fg-muted transition-colors hover:border-fg-muted disabled:text-fg-disabled disabled:hover:border-control aria-invalid:border-danger";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(fieldBase, "h-9", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(fieldBase, "min-h-24 py-2 leading-relaxed", className)} {...props} />;
}

export function FieldError({ id, errors }: { id: string; errors?: string[] }) {
  if (!errors?.length) return null;
  return (
    <p id={id} className="text-danger text-[13px]">
      {errors[0]}
    </p>
  );
}

export function Field({
  name,
  label,
  errors,
  hint,
  children,
}: {
  name: string;
  label: string;
  errors?: string[];
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      {children}
      {hint && !errors?.length ? <p className="text-fg-muted text-xs">{hint}</p> : null}
      <FieldError id={`${name}-error`} errors={errors} />
    </div>
  );
}

const ALERT_TONE = {
  neutral: { status: "idle", icon: Info },
  success: { status: "success", icon: CircleCheck },
  warning: { status: "warning", icon: TriangleAlert },
  danger: { status: "danger", icon: OctagonAlert },
} as const;

/** Monochrome notice; color appears only on the status icon, whose shape also says what it is. */
export function Alert({
  tone = "neutral",
  title,
  children,
  action,
  className,
}: {
  tone?: keyof typeof ALERT_TONE;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "border-line bg-surface flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border px-3.5 py-2.5",
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <StatusIcon
          status={ALERT_TONE[tone].status}
          icon={ALERT_TONE[tone].icon}
          size={16}
          className="mt-[3px]"
        />
        <div className="min-w-0">
          {title ? <p className="text-fg font-medium">{title}</p> : null}
          {children ? <div className="text-fg-2">{children}</div> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

/** Spec §6: centered 32px monochrome icon, 16/600 title, one line, one button. */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-14 text-center", className)}>
      {icon ? <div className="text-fg-muted mb-4 [&_svg]:size-8 [&_svg]:stroke-[1.25]">{icon}</div> : null}
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="text-fg-2 mt-1 max-w-sm">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="border-line bg-surface text-fg-2 rounded-sm border px-1.5 py-0.5 font-mono text-[11px]">
      {children}
    </kbd>
  );
}

/** Technical identifier: ids, slugs, regions, milestones. */
export function Mono({ className, ...props }: ComponentProps<"span">) {
  return <span className={cn("text-fg-2 font-mono text-xs", className)} {...props} />;
}

/** Loading placeholder with the shape of the content it replaces (no shimmer under reduced motion). */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      aria-hidden
      className={cn("bg-elevated animate-pulse rounded motion-reduce:animate-none", className)}
      {...props}
    />
  );
}

export function SkeletonRows({ rows = 4, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 w-full" style={{ opacity: 1 - i * 0.15 }} />
      ))}
    </div>
  );
}
