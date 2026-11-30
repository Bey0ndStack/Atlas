import { Archive, FolderKanban, Plus } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { PageHeader } from "@/components/workspace/page-header";
import { ProjectCard } from "@/components/workspace/project-card";
import { cn } from "@/lib/cn";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { listProjects } from "@/server/projects/service";

export const metadata = { title: "Projects" };

export default async function ProjectsPage({
  params,
  searchParams,
}: {
  params: Promise<{ org: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ org }, { view }] = await Promise.all([params, searchParams]);
  const archived = view === "archived";
  const user = await requireUser();
  const { ctx, projects } = await orNotFound(listProjects(actorFrom(user), org, { archived }));
  const base = `/w/${ctx.organizationSlug}/projects`;

  return (
    <>
      <PageHeader
        title="Projects"
        description="Each project is one system: its requirements, architecture decisions and generated infrastructure."
        actions={
          <ButtonLink href={`${base}/new`}>
            <Plus aria-hidden /> New project
          </ButtonLink>
        }
      />
      <div role="tablist" aria-label="Project filter" className="border-border flex gap-1 border-b">
        {[
          { label: "Active", href: base, on: !archived },
          { label: "Archived", href: `${base}?view=archived`, on: archived },
        ].map((t) => (
          <Link
            key={t.label}
            role="tab"
            aria-selected={t.on}
            href={t.href}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-sm font-semibold",
              t.on
                ? "border-signal text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            {t.label}
          </Link>
        ))}
      </div>
      {projects.length ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard key={p.id} orgSlug={ctx.organizationSlug} project={p} />
          ))}
        </div>
      ) : archived ? (
        <EmptyState
          icon={<Archive />}
          title="No archived projects"
          description="Archived projects keep their full history and can be restored."
        />
      ) : (
        <EmptyState
          icon={<FolderKanban />}
          title="No active projects"
          description="Start by describing a system you want to run on AWS."
          action={<ButtonLink href={`${base}/new`}>Create project</ButtonLink>}
        />
      )}
    </>
  );
}
