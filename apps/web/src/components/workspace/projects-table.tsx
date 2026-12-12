import Link from "next/link";
import { DemoBadge, StatusIcon } from "@/components/ui/badges";
import { Table, TD, TH, THead, TR } from "@/components/ui/table";
import { timeAgo } from "@/lib/format";
import { stageLabel } from "@/lib/lifecycle";
import type { Project } from "@/server/db/schema";

/** Minimal project rows: name, mono identifier, stage with status dot, updated time (spec §6). */
export function ProjectsTable({
  orgSlug,
  projects,
  compact = false,
}: {
  orgSlug: string;
  projects: Project[];
  compact?: boolean;
}) {
  return (
    <Table>
      <THead>
        <tr>
          <TH>Project</TH>
          {!compact ? <TH className="hidden md:table-cell">Identifier</TH> : null}
          <TH className="hidden sm:table-cell">Stage</TH>
          <TH className="hidden lg:table-cell">Provider</TH>
          <TH className="text-right">Updated</TH>
        </tr>
      </THead>
      <tbody>
        {projects.map((p) => (
          <TR key={p.id} className="group relative">
            <TD className="w-full max-w-0">
              <div className="flex min-w-0 items-center gap-2">
                <Link
                  href={`/w/${orgSlug}/projects/${p.slug}`}
                  className="text-fg truncate font-medium after:absolute after:inset-0"
                >
                  {p.name}
                </Link>
                {p.isDemo ? <DemoBadge /> : null}
              </div>
              {!compact && p.description ? (
                <p className="text-fg-muted truncate text-[13px]">{p.description}</p>
              ) : null}
            </TD>
            {!compact ? (
              <TD className="hidden w-px pr-8 md:table-cell">
                <span className="text-fg-2 font-mono text-xs whitespace-nowrap">{p.slug}</span>
              </TD>
            ) : null}
            <TD className="hidden w-40 sm:table-cell">
              <span className="text-fg-2 inline-flex items-center gap-2 text-[13px] whitespace-nowrap">
                {/* Stage names come from lib/lifecycle.ts, which never labels an unbuilt stage as reached. */}
                <StatusIcon status="idle" />
                {p.archivedAt ? "Archived" : stageLabel(p.stage)}
              </span>
            </TD>
            <TD className="hidden w-24 lg:table-cell">
              <span className="text-fg-2 font-mono text-xs">{p.cloudProvider.toLowerCase()}</span>
            </TD>
            <TD className="text-fg-muted w-32 text-right text-[13px] whitespace-nowrap">
              {timeAgo(p.updatedAt)}
            </TD>
          </TR>
        ))}
      </tbody>
    </Table>
  );
}
