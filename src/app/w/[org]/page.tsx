import { Activity, FolderKanban, Plus } from "lucide-react";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { Alert, Card, CardHeader, EmptyState } from "@/components/ui/primitives";
import { PageHeader } from "@/components/workspace/page-header";
import { ProjectCard } from "@/components/workspace/project-card";
import { describeActivity, timeAgo } from "@/lib/format";
import { LIFECYCLE } from "@/lib/lifecycle";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getWorkspaceOverview } from "@/server/projects/service";

export const metadata = { title: "Overview" };

export default async function OverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ org: string }>;
  searchParams: Promise<{ welcome?: string }>;
}) {
  const [{ org }, { welcome }] = await Promise.all([params, searchParams]);
  const user = await requireUser();
  const { ctx, plan, counts, recentProjects, recentActivity } = await orNotFound(
    getWorkspaceOverview(actorFrom(user), org),
  );
  const limit = plan.limits.activeProjects;
  const base = `/w/${ctx.organizationSlug}`;

  return (
    <>
      <PageHeader
        title={`Welcome${welcome ? "" : " back"}, ${user.name.split(" ")[0]}`}
        description="Your infrastructure projects and what changed recently."
        actions={
          <ButtonLink href={`${base}/projects/new`}>
            <Plus aria-hidden /> New project
          </ButtonLink>
        }
      />

      {welcome ? (
        <Alert tone="success" title="Your workspace is ready">
          Create a project for each system you want to design. Atlas keeps its history as you go.
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          label="Active projects"
          value={counts.active}
          sub={limit === null ? "Unlimited on your plan" : `of ${limit} on ${plan.name}`}
        />
        <Stat label="Archived projects" value={counts.archived} sub="Restore any time" />
        <Stat label="Cloud provider" value="AWS" sub="Terraform HCL output" mono />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader
            title="Recent projects"
            action={
              <Link href={`${base}/projects`} className="text-accent text-sm font-semibold hover:underline">
                View all
              </Link>
            }
          />
          <div className="p-5">
            {recentProjects.length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {recentProjects.map((p) => (
                  <ProjectCard key={p.id} orgSlug={ctx.organizationSlug} project={p} />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={<FolderKanban />}
                title="No projects yet"
                description="A project holds one system's requirements, architecture decisions, diagrams and generated Terraform."
                action={<ButtonLink href={`${base}/projects/new`}>Create your first project</ButtonLink>}
              />
            )}
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Activity" />
            {recentActivity.length ? (
              <ol className="divide-border divide-y">
                {recentActivity.map((a) => (
                  <li key={a.id} className="flex gap-3 px-5 py-3 text-sm">
                    <Activity className="text-muted-foreground mt-0.5 size-4 shrink-0" aria-hidden />
                    <div className="min-w-0">
                      <p>
                        <span className="font-semibold">{a.actorName ?? "Someone"}</span>{" "}
                        {describeActivity(a.action)}{" "}
                        {a.projectSlug ? (
                          <Link
                            href={`${base}/projects/${a.projectSlug}`}
                            className="text-accent font-semibold hover:underline"
                          >
                            {a.projectName}
                          </Link>
                        ) : null}
                      </p>
                      <p className="text-muted-foreground text-xs">{timeAgo(a.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-muted-foreground px-5 py-6 text-sm">Nothing yet.</p>
            )}
          </Card>

          <Card>
            <CardHeader title="How Atlas works" description="The AI proposes. You approve." />
            <ol className="space-y-3 px-5 py-4 text-sm">
              {LIFECYCLE.map((s, i) => (
                <li key={s.stage} className="flex gap-3">
                  <span className="border-border text-muted-foreground flex size-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px]">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold">{s.label}</p>
                    <p className="text-muted-foreground text-xs">
                      {s.available ? "Available" : `In development · Milestone ${s.milestone}`}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </>
  );
}

function Stat({
  label,
  value,
  sub,
  mono,
}: {
  label: string;
  value: string | number;
  sub: string;
  mono?: boolean;
}) {
  return (
    <Card className="px-5 py-4">
      <p className="text-muted-foreground text-sm">{label}</p>
      <p className={mono ? "mt-1 font-mono text-2xl font-bold" : "mt-1 text-3xl font-bold tabular-nums"}>
        {value}
      </p>
      <p className="text-muted-foreground mt-1 text-xs">{sub}</p>
    </Card>
  );
}
