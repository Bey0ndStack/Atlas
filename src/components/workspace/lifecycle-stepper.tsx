import { Circle, CircleDot } from "lucide-react";
import { cn } from "@/lib/cn";
import { LIFECYCLE } from "@/lib/lifecycle";
import type { ProjectStageValue } from "@/server/db/schema";

/** Project progress indicator. Planned stages are shown as such, never as clickable features. */
export function LifecycleStepper({ current }: { current: ProjectStageValue }) {
  const idx = LIFECYCLE.findIndex((s) => s.stage === current);
  return (
    <ol aria-label="Project progress" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {LIFECYCLE.map((s, i) => {
        const isCurrent = i === idx;
        return (
          <li
            key={s.stage}
            aria-current={isCurrent ? "step" : undefined}
            className={cn(
              "rounded-md border px-3 py-2.5",
              isCurrent ? "border-signal/60 bg-signal/5" : "border-border",
            )}
          >
            <div className="flex items-center gap-2 text-sm font-semibold">
              {isCurrent ? (
                <CircleDot className="text-signal size-4" aria-hidden />
              ) : (
                <Circle className="text-muted-foreground size-4" aria-hidden />
              )}
              <span className={cn(!isCurrent && "text-muted-foreground")}>{s.label}</span>
            </div>
            <p className="text-muted-foreground mt-1 font-mono text-[11px]">
              {s.available ? "available" : `planned · M${s.milestone}`}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
