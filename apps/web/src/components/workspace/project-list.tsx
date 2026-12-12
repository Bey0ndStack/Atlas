import { ChevronRight, Cloud } from "lucide-react";
import Link from "next/link";
import { STAGE_ICONS } from "@/components/brand/atlas-icons";
import { DemoBadge, StatusBadge } from "@/components/ui/badges";
import { cn } from "@/lib/cn";
import { timeAgo } from "@/lib/format";
import { effectiveStage, LIFECYCLE, stageLabel } from "@/lib/lifecycle";
import type { Project } from "@/server/db/schema";

/**
 * Project rows (ADR-0023): an icon tile for the stage the project has reached, the name with a one-line
 * description, the stage as a chip, the provider and the time of the last change. The whole row is the link.
 * `compact` drops description, identifier and provider for the dashboard.
 */
export function ProjectList({
  orgSlug,
  projects,
  compact = false,
}: {
  orgSlug: string;
  projects: Project[];
  compact?: boolean;
}) {
  return (
    <ul
      aria-label="Projects"
      className="border-line bg-surface/40 shadow-card divide-line divide-y overflow-hidden rounded-xl border"
    >
      {projects.map((p) => {
        const stage = effectiveStage(p.stage);
        const Icon =
          STAGE_ICONS[
            Math.max(
              0,
              LIFECYCLE.findIndex((s) => s.stage === stage),
            )
          ] ?? STAGE_ICONS[0];
        return (
          <li
            key={p.id}
            className={cn(
              "group hover:bg-hover/50 relative flex items-center gap-3.5 px-4 py-3.5 transition-colors sm:gap-4 sm:px-5",
              "before:bg-brand before:absolute before:inset-y-3 before:left-0 before:w-0.5 before:rounded-r before:opacity-0 before:transition-opacity group-hover:before:opacity-100 hover:before:opacity-100",
            )}
          >
            <span
              className="border-line bg-elevated text-accent grid size-10 shrink-0 place-items-center rounded-xl border"
              aria-hidden
            >
              <Icon size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <Link
                  href={`/w/${orgSlug}/projects/${p.slug}`}
                  className="text-fg truncate font-medium after:absolute after:inset-0"
                >
                  {p.name}
                </Link>
                {p.isDemo ? <DemoBadge /> : null}
              </div>
              <p className="text-fg-muted flex min-w-0 items-center gap-2 text-[13px]">
                {!compact && p.description ? (
                  <span className="truncate">{p.description}</span>
                ) : (
                  <span className="truncate font-mono text-xs">{p.slug}</span>
                )}
              </p>
            </div>
            {!compact ? (
              <span className="text-fg-2 bg-elevated/70 border-line hidden h-6 w-52 shrink-0 items-center rounded-md border px-2 font-mono text-xs xl:inline-flex">
                <span className="truncate">{p.slug}</span>
              </span>
            ) : null}
            <span className="hidden shrink-0 sm:flex sm:w-36">
              <StatusBadge status="idle">{p.archivedAt ? "Archived" : stageLabel(p.stage)}</StatusBadge>
            </span>
            {!compact ? (
              <span className="text-fg-2 hidden w-14 shrink-0 items-center gap-1.5 text-[13px] lg:inline-flex">
                <Cloud size={14} className="text-fg-muted" aria-hidden />
                {p.cloudProvider.toLowerCase() === "aws" ? "AWS" : p.cloudProvider.toLowerCase()}
              </span>
            ) : null}
            <span className="text-fg-muted flex shrink-0 items-center justify-end gap-1 text-[13px] whitespace-nowrap sm:w-28">
              <span className="hidden sm:inline">{timeAgo(p.updatedAt)}</span>
              <ChevronRight
                size={16}
                aria-hidden
                className="transition-transform group-hover:translate-x-0.5"
              />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
