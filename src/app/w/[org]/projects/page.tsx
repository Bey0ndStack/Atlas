import { IconArchive, IconFolders, IconPlus } from "@tabler/icons-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { PageHeader } from "@/components/workspace/page-header";
import { ProjectsTable } from "@/components/workspace/projects-table";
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
          <ButtonLink href={`${base}/new`} variant="primary">
            <IconPlus aria-hidden /> New project
          </ButtonLink>
        }
      />
      <div className="space-y-4">
        <div role="tablist" aria-label="Project filter" className="flex gap-5">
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
                "border-b py-1.5 text-[13px] font-medium transition-colors",
                t.on ? "border-fg text-fg" : "text-fg-muted hover:text-fg-2 border-transparent",
              )}
            >
              {t.label}
            </Link>
          ))}
        </div>
        {projects.length ? (
          <ProjectsTable orgSlug={ctx.organizationSlug} projects={projects} />
        ) : (
          <div className="border-line rounded-lg border border-dashed">
            {archived ? (
              <EmptyState
                icon={<IconArchive />}
                title="No archived projects"
                description="Archived projects keep their full history and can be restored."
              />
            ) : (
              <EmptyState
                icon={<IconFolders />}
                title="No active projects"
                description="Start by describing a system you want to run on AWS."
                action={
                  <ButtonLink href={`${base}/new`} variant="secondary">
                    Create project
                  </ButtonLink>
                }
              />
            )}
          </div>
        )}
      </div>
    </>
  );
}
