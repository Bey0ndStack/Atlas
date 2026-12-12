import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/primitives";
import { ActivityFeed } from "@/components/workspace/activity-feed";
import { RequirementsWorkspace } from "@/components/requirements/requirements-workspace";
import { ProjectLifecycle } from "@/components/workspace/project-lifecycle";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject, getProjectActivity } from "@/server/projects/service";
import { getRequirementsProgress } from "@/server/requirements/progress";
import { can } from "@/server/tenancy/permissions";

export async function generateMetadata({ params }: { params: Promise<{ project: string }> }) {
  return { title: (await params).project };
}

export default async function ProjectWorkspacePage({
  params,
}: {
  params: Promise<{ org: string; project: string }>;
}) {
  const { org, project: projectSlug } = await params;
  const user = await requireUser();
  const { ctx, project } = await orNotFound(getProject(actorFrom(user), org, projectSlug));
  const [activity, progress] = await Promise.all([
    getProjectActivity(ctx, project.id),
    project.stage === "REQUIREMENTS" ? getRequirementsProgress(ctx, project.id) : Promise.resolve(0),
  ]);
  const archived = Boolean(project.archivedAt);
  const base = `/w/${ctx.organizationSlug}/projects/${project.slug}`;

  return (
    <>
      <ProjectLifecycle
        stage={project.stage}
        progress={progress}
        org={ctx.organizationSlug}
        project={project.slug}
        apiEnabled={Boolean(process.env.ATLAS_API_URL)}
      >
        {process.env.ATLAS_API_URL ? (
          <RequirementsWorkspace
            org={ctx.organizationSlug}
            project={project.slug}
            canEdit={can(ctx.role, "project:update")}
          />
        ) : (
          <Alert tone="warning" title="Atlas API not connected">
            The requirements engine runs in the Atlas API service. Set ATLAS_API_URL for the web app to enable
            it.
          </Alert>
        )}
      </ProjectLifecycle>

      {archived ? (
        <p className="text-fg-2 border-line mt-8 border-l-2 pl-3 text-[13px]">
          This project is archived and read-only until restored. Its history is preserved.
        </p>
      ) : null}

      <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Card
          title="Recent activity"
          action={
            <Link
              href={`${base}/activity`}
              className="text-fg-2 hover:text-fg text-xs font-medium underline-offset-4 hover:underline"
            >
              All activity
            </Link>
          }
        >
          <ActivityFeed items={activity} compact allHref={`${base}/activity`} />
        </Card>

        <Card title="Properties" aria-label="Project summary">
          <dl className="divide-line divide-y text-[13px]">
            {[
              ["identifier", project.slug],
              ["id", project.id.slice(0, 8)],
              ["provider", project.cloudProvider.toLowerCase()],
              ["iac", "terraform"],
              ["created", project.createdAt.toISOString().slice(0, 10)],
            ].map(([k, v]) => (
              <div key={k} className="flex h-9 items-center justify-between gap-3 first:pt-0 last:pb-0">
                <dt className="text-fg-muted">{k}</dt>
                <dd
                  className="text-fg-2 truncate font-mono text-xs"
                  title={k === "id" ? project.id : undefined}
                >
                  {v}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
    </>
  );
}
