import { History, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { Alert, Badge, Card, CardHeader } from "@/components/ui/primitives";
import { LifecycleStepper } from "@/components/workspace/lifecycle-stepper";
import { PageHeader } from "@/components/workspace/page-header";
import { describeActivity, timeAgo } from "@/lib/format";
import { LIFECYCLE } from "@/lib/lifecycle";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject, getProjectActivity } from "@/server/projects/service";
import { can } from "@/server/tenancy/permissions";
import { ArchiveProjectForm, EditProjectForm } from "../project-forms";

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
  const activity = await getProjectActivity(ctx, project.id);
  const stage = LIFECYCLE.find((s) => s.stage === project.stage)!;
  const archived = Boolean(project.archivedAt);

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/w/${ctx.organizationSlug}/projects`} className="hover:text-foreground">
            ← Projects
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {project.name}
            <Badge tone="accent">{project.cloudProvider}</Badge>
            {project.isDemo ? <Badge tone="warning">Demo data</Badge> : null}
            {archived ? <Badge tone="danger">Archived</Badge> : null}
          </span>
        }
        description={project.description || undefined}
      />

      {archived ? (
        <Alert tone="warning" title="This project is archived">
          It is read-only until restored. Its history is preserved.
        </Alert>
      ) : null}

      <LifecycleStepper current={project.stage} />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={`Current stage: ${stage.label}`} description={stage.description} />
            <div className="flex gap-4 px-5 py-5">
              <MessagesSquare className="text-signal mt-0.5 size-5 shrink-0" aria-hidden />
              <div className="text-sm">
                <p className="font-semibold">
                  The AI Architecture Engineer is not available in this build yet.
                </p>
                <p className="text-muted-foreground mt-1">
                  It ships in Milestone {stage.milestone}: you will describe this system in plain language,
                  Atlas will extract a structured Requirements IR, mark what is unknown instead of guessing,
                  and ask only the questions that matter. Nothing is generated without your approval.
                </p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Project details" />
            <div className="px-5 py-5">
              <EditProjectForm
                orgSlug={ctx.organizationSlug}
                projectId={project.id}
                name={project.name}
                description={project.description}
                readOnly={archived || !can(ctx.role, "project:update")}
              />
            </div>
          </Card>

          {can(ctx.role, "project:archive") ? (
            <Card>
              <CardHeader
                title={archived ? "Restore project" : "Archive project"}
                description={
                  archived
                    ? "Make this project active and editable again."
                    : "Archived projects are read-only and don't count toward your plan's active project limit. Nothing is deleted."
                }
              />
              <div className="px-5 py-5">
                <ArchiveProjectForm
                  orgSlug={ctx.organizationSlug}
                  projectId={project.id}
                  archived={archived}
                />
              </div>
            </Card>
          ) : null}
        </div>

        <Card className="h-fit">
          <CardHeader
            title={
              <span className="flex items-center gap-2">
                <History className="size-4" aria-hidden />
                Project history
              </span>
            }
          />
          <ol className="divide-border divide-y">
            {activity.map((a) => (
              <li key={a.id} className="px-5 py-3 text-sm">
                <p>
                  <span className="font-semibold">{a.actorName ?? "Someone"}</span>{" "}
                  {describeActivity(a.action)}
                  {Array.isArray(a.metadata.fields) ? (
                    <span className="text-muted-foreground">
                      {" "}
                      ({(a.metadata.fields as string[]).join(", ")})
                    </span>
                  ) : null}
                </p>
                <p className="text-muted-foreground text-xs" title={a.createdAt.toISOString()}>
                  {timeAgo(a.createdAt)}
                </p>
              </li>
            ))}
          </ol>
          <dl className="border-border grid grid-cols-2 gap-y-2 border-t px-5 py-4 text-xs">
            <dt className="text-muted-foreground">Created</dt>
            <dd className="text-right">
              {project.createdAt.toLocaleDateString("en", { dateStyle: "medium" })}
            </dd>
            <dt className="text-muted-foreground">Project ID</dt>
            <dd className="truncate text-right font-mono" title={project.id}>
              {project.id.slice(0, 8)}
            </dd>
          </dl>
        </Card>
      </div>
    </>
  );
}
