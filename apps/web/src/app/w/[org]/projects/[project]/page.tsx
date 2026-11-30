import { IconMessageCircle } from "@tabler/icons-react";
import Link from "next/link";
import { DemoBadge, KeyValueBadge, StatusBadge } from "@/components/ui/badges";
import { Section } from "@/components/ui/primitives";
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
            {archived ? <StatusBadge status="idle">archived</StatusBadge> : null}
          </>
        }
        description={project.description || undefined}
      />

      <LifecycleStepper current={project.stage} progress={0} />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-10">
          {archived ? (
            <p className="text-fg-2 border-line border-l-2 pl-3 text-[13px]">
              This project is archived and read-only until restored. Its history is preserved.
            </p>
          ) : null}

          <Section title={`Current stage · ${stage.label}`} description={stage.description}>
            <div className="border-line flex gap-3 rounded-lg border border-dashed px-4 py-4">
              <IconMessageCircle
                size={18}
                stroke={1.5}
                className="text-fg-muted mt-0.5 shrink-0"
                aria-hidden
              />
              <div className="text-[13px]">
                <p className="font-medium">The AI Architecture Engineer isn’t available in this build yet.</p>
                <p className="text-fg-2 mt-1 leading-relaxed">
                  It ships in <span className="font-mono text-xs">M{stage.milestone}</span>: you’ll describe
                  this system in plain language, Atlas will extract a structured Requirements IR, mark what is
                  unknown instead of guessing, and ask only the questions that matter. Nothing is generated
                  without your approval.
                </p>
              </div>
            </div>
          </Section>

          <Section title="Details">
            <EditProjectForm
              orgSlug={ctx.organizationSlug}
              projectId={project.id}
              name={project.name}
              description={project.description}
              readOnly={archived || !can(ctx.role, "project:update")}
            />
          </Section>

          {can(ctx.role, "project:archive") ? (
            <Section
              title={archived ? "Restore project" : "Archive project"}
              description={
                archived
                  ? "Make this project active and editable again."
                  : "Archived projects are read-only and don’t count toward your plan’s limit. Nothing is deleted."
              }
              className="border-line border-t pt-8"
            >
              <ArchiveProjectForm orgSlug={ctx.organizationSlug} projectId={project.id} archived={archived} />
            </Section>
          ) : null}
        </div>

        <aside className="space-y-8">
          <Section title="Properties">
            <dl className="divide-line border-line divide-y border-y text-[13px]">
              {[
                ["identifier", project.slug],
                ["id", project.id.slice(0, 8)],
                ["provider", project.cloudProvider.toLowerCase()],
                ["iac", "terraform"],
                ["created", project.createdAt.toISOString().slice(0, 10)],
              ].map(([k, v]) => (
                <div key={k} className="flex h-9 items-center justify-between gap-3">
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
          </Section>

          <Section title="History">
            <ol className="border-line space-y-4 border-l pl-4">
              {activity.map((a) => (
                <li key={a.id} className="relative text-[13px]">
                  <span
                    className="bg-line-strong absolute top-[7px] -left-[19.5px] size-1.5 rounded-full"
                    aria-hidden
                  />
                  <p className="text-fg-2">
                    <span className="text-fg font-medium">{a.actorName ?? "Someone"}</span>{" "}
                    {describeActivity(a.action)}
                    {Array.isArray(a.metadata.fields) ? (
                      <span className="text-fg-muted font-mono text-xs">
                        {" "}
                        ({(a.metadata.fields as string[]).join(", ")})
                      </span>
                    ) : null}
                  </p>
                  <p className="text-fg-muted text-xs" title={a.createdAt.toISOString()}>
                    {timeAgo(a.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          </Section>
        </aside>
      </div>
    </>
  );
}
