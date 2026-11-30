import { IconCheck } from "@tabler/icons-react";
import { cn } from "@/lib/cn";
import { LIFECYCLE } from "@/lib/lifecycle";
import type { ProjectStageValue } from "@/server/db/schema";

type SegmentState = "done" | "active" | "planned";

/**
 * Project stage stepper (spec §5): one hairline container split into equal segments. States are derived
 * from the project's real stage; progress is real (0% until the stage's features exist), so nothing
 * here implies functionality that isn't built.
 */
export function LifecycleStepper({
  current,
  progress = 0,
}: {
  current: ProjectStageValue;
  progress?: number;
}) {
  const idx = LIFECYCLE.findIndex((s) => s.stage === current);
  return (
    <ol
      aria-label="Project progress"
      className="bg-line border-line grid grid-cols-1 gap-px overflow-hidden rounded-lg border sm:grid-cols-3 xl:grid-cols-6"
    >
      {LIFECYCLE.map((s, i) => {
        const state: SegmentState = i < idx ? "done" : i === idx ? "active" : "planned";
        const pct = state === "done" ? 100 : state === "active" ? Math.max(0, Math.min(100, progress)) : 0;
        return (
          <li
            key={s.stage}
            aria-current={state === "active" ? "step" : undefined}
            className={cn(
              "hover:bg-elevated relative px-4 pt-3.5 pb-4 transition-colors",
              state === "active" ? "bg-surface" : "bg-bg",
            )}
          >
            <div className="flex items-center gap-2.5">
              <Marker state={state} />
              <span
                className={cn(
                  "text-sm font-medium",
                  state === "active" ? "text-fg" : state === "done" ? "text-fg-2" : "text-fg-muted",
                )}
              >
                {s.label}
              </span>
              <span className="text-fg-muted ml-auto font-mono text-[11px]">M{s.milestone}</span>
            </div>
            <p
              className={cn(
                "mt-1.5 flex items-center gap-1.5 pl-[26px] font-mono text-xs",
                state === "active" ? "text-fg-2" : "text-fg-muted",
              )}
            >
              {state === "done" ? <span className="atlas-dot bg-success" aria-hidden /> : null}
              {state === "done" ? "done" : state === "active" ? `current · ${pct}%` : "planned"}
            </p>
            {state !== "planned" ? (
              <span className="bg-line absolute inset-x-0 bottom-0 h-0.5" aria-hidden>
                <span
                  className={cn("block h-full", state === "done" ? "bg-fg-muted" : "bg-fg")}
                  style={{ width: `${pct}%` }}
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
        <IconCheck size={11} stroke={2.5} />
      </span>
    );
  }
  return (
    <span className="border-line-strong size-4 shrink-0 rounded-full border border-dashed" aria-hidden />
  );
}
