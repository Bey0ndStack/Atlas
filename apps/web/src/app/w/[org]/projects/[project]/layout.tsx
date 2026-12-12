import Link from "next/link";
import type { ReactNode } from "react";
import { DemoBadge, KeyValueBadge, StatusBadge } from "@/components/ui/badges";
import { PageHeader } from "@/components/workspace/page-header";
import { ProjectTabs } from "@/components/workspace/project-tabs";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject } from "@/server/projects/service";

/** Shared project header and sub-navigation for every project screen. */
export default async function ProjectLayout({
  params,
  children,
}: {
  params: Promise<{ org: string; project: string }>;
  children: ReactNode;
}) {
  const { org, project: projectSlug } = await params;
  const user = await requireUser();
  const { ctx, project } = await orNotFound(getProject(actorFrom(user), org, projectSlug));
  const base = `/w/${ctx.organizationSlug}/projects/${project.slug}`;
  return (
    <>
      <PageHeader
        back={
          <Link href={`/w/${ctx.organizationSlug}/projects`} className="hover:text-fg">
            ← Projects
          </Link>
        }
        title={project.name}
        badges={
          <>
            <KeyValueBadge k="cloud">AWS</KeyValueBadge>
            {project.isDemo ? <DemoBadge /> : null}
            {project.archivedAt ? <StatusBadge status="idle">archived</StatusBadge> : null}
          </>
        }
        description={project.description || undefined}
      />
      <ProjectTabs
        tabs={[
          { href: base, label: "Overview" },
          { href: `${base}/architecture`, label: "Architecture" },
          { href: `${base}/design`, label: "Designer" },
          { href: `${base}/terraform`, label: "Terraform" },
          { href: `${base}/findings`, label: "Findings" },
          { href: `${base}/decisions`, label: "Decisions" },
          { href: `${base}/activity`, label: "Activity" },
          { href: `${base}/settings`, label: "Settings" },
        ]}
      />
      {children}
    </>
  );
}
