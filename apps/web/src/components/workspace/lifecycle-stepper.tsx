import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import type { LifecycleView, SegmentState } from "@/lib/lifecycle";

/**
 * Project stage stepper (spec §5): one hairline container split into equal segments. Segments come from
 * `lifecycleView` (lib/lifecycle.ts), which derives them from the project's real stage and approval and never
 * shows an unavailable stage as done or current.
 */
export function LifecycleStepper({ segments }: { segments: LifecycleView["segments"] }) {
  return (
    <ol
      aria-label="Project progress"
      className="bg-line border-line grid grid-cols-1 gap-px overflow-hidden rounded-lg border sm:grid-cols-3 xl:grid-cols-6"
    >
      {segments.map((s) => {
        return (
          <li
            key={s.stage}
            data-state={s.state}
            aria-current={s.state === "active" ? "step" : undefined}
            className={cn(
              "hover:bg-elevated relative px-4 pt-3.5 pb-4 transition-colors",
              s.state === "active" ? "bg-surface" : "bg-bg",
            )}
          >
            <div className="flex items-center gap-2.5">
              <Marker state={s.state} />
              <span
                className={cn(
                  "text-sm font-medium",
                  s.state === "active" ? "text-fg" : s.state === "done" ? "text-fg-2" : "text-fg-muted",
                )}
              >
                {s.label}
              </span>
              <span className="text-fg-muted ml-auto font-mono text-[11px]">M{s.milestone}</span>
            </div>
            <p
              className={cn(
                "mt-1.5 flex items-center gap-1.5 pl-[26px] font-mono text-xs",
                s.state === "active" ? "text-fg-2" : "text-fg-muted",
              )}
            >
              {s.state === "done" ? <span className="atlas-dot bg-success" aria-hidden /> : null}
              {s.status}
            </p>
            {s.state === "done" || s.state === "active" ? (
              <span className="bg-line absolute inset-x-0 bottom-0 h-0.5" aria-hidden>
                <span
                  className={cn("block h-full", s.state === "done" ? "bg-fg-muted" : "bg-fg")}
                  style={{ width: `${s.progress}%` }}
                />
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

function Marker({ state }: { state: SegmentState }) {
  if (state === "active") {
    return (
      <span className="bg-fg flex size-4 shrink-0 items-center justify-center rounded-full" aria-hidden>
        <span className="bg-bg size-1.5 rounded-full" />
      </span>
    );
  }
  if (state === "done") {
    return (
      <span
        className="bg-elevated text-fg flex size-4 shrink-0 items-center justify-center rounded-full"
        aria-hidden
      >
        <Check size={11} strokeWidth={2.5} />
      </span>
    );
  }
  return (
    <span
      className={cn(
        "size-4 shrink-0 rounded-full border border-dashed",
        state === "unavailable" ? "border-line opacity-60" : "border-line-strong",
      )}
      aria-hidden
    />
  );
}
