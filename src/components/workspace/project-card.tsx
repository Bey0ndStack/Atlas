import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/primitives";
import { timeAgo } from "@/lib/format";
import { stageLabel } from "@/lib/lifecycle";
import type { Project } from "@/server/db/schema";

export function ProjectCard({ orgSlug, project }: { orgSlug: string; project: Project }) {
  return (
    <Link
      href={`/w/${orgSlug}/projects/${project.slug}`}
      className="group border-border bg-surface hover:border-signal/50 flex flex-col rounded-lg border p-4 transition-colors"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-bold">{project.name}</h3>
        <ArrowUpRight
          className="text-muted-foreground group-hover:text-signal size-4 transition-colors"
          aria-hidden
        />
      </div>
      <p className="text-muted-foreground mt-1 line-clamp-2 min-h-10 text-sm">
        {project.description || "No description yet."}
      </p>
      <div className="text-muted-foreground mt-4 flex flex-wrap items-center gap-1.5 text-xs">
        <Badge tone="accent">{project.cloudProvider}</Badge>
        <Badge>{stageLabel(project.stage)}</Badge>
        {project.isDemo ? <Badge tone="warning">Demo data</Badge> : null}
        {project.archivedAt ? <Badge tone="danger">Archived</Badge> : null}
        <span className="ml-auto">Updated {timeAgo(project.updatedAt)}</span>
      </div>
    </Link>
  );
}
