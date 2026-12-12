import { Folders, Plus } from "lucide-react";
import Link from "next/link";
import { STAGE_ICONS } from "@/components/brand/atlas-icons";
import { StatusIcon } from "@/components/ui/badges";
import { ButtonLink } from "@/components/ui/button";
import { Alert, EmptyState, Section } from "@/components/ui/primitives";
import { PageHeader } from "@/components/workspace/page-header";
import { ProjectsTable } from "@/components/workspace/projects-table";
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
          <ButtonLink href={`${base}/projects/new`} variant="primary">
            <Plus aria-hidden /> New project
          </ButtonLink>
        }
      />

      {welcome ? (
        <Alert tone="success" title="Your workspace is ready">
          Create a project for each system you want to design. Atlas keeps its history as you go.
        </Alert>
      ) : null}

      <dl className="border-line divide-line grid grid-cols-1 divide-y border-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Stat
          label="Active projects"
          value={String(counts.active)}
          sub={limit === null ? "Unlimited" : `of ${limit} on ${plan.name}`}
        />
        <Stat label="Archived" value={String(counts.archived)} sub="Restorable any time" />
        <Stat label="Target" value="aws – terraform" sub="Provider – IaC output" mono />
      </dl>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Section
          title="Recent projects"
          action={
            recentProjects.length ? (
              <Link href={`${base}/projects`} className="text-fg-2 hover:text-fg text-[13px]">
                View all →
              </Link>
            ) : null
          }
        >
          {recentProjects.length ? (
            <ProjectsTable orgSlug={ctx.organizationSlug} projects={recentProjects} compact />
          ) : (
            <div className="border-line rounded-lg border border-dashed">
              <EmptyState
                icon={<Folders />}
                title="No projects yet"
                description="A project holds one system's requirements, architecture decisions and generated Terraform."
                action={
                  <ButtonLink href={`${base}/projects/new`} variant="secondary">
                    Create your first project
                  </ButtonLink>
                }
              />
            </div>
          )}
        </Section>

        <div className="space-y-10">
          <Section title="Activity">
            {recentActivity.length ? (
              <ol className="border-line relative space-y-4 border-l pl-4">
                {recentActivity.map((a) => (
                  <li key={a.id} className="relative text-[13px]">
                    <span className="bg-line-strong absolute top-[11px] -left-4 h-px w-3" aria-hidden />
                    <p className="text-fg-2">
                      <span className="text-fg font-medium">{a.actorName ?? "Someone"}</span>{" "}
                      {describeActivity(a.action, Boolean(a.projectSlug))}{" "}
                      {a.projectSlug ? (
                        <Link href={`${base}/projects/${a.projectSlug}`} className="text-fg hover:underline">
                          {a.projectName}
                        </Link>
                      ) : null}
                    </p>
                    <p className="text-fg-muted text-xs">{timeAgo(a.createdAt)}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-fg-muted text-[13px]">Nothing yet.</p>
            )}
          </Section>

          <Section title="How Atlas works" description="The AI proposes. You approve.">
            <ol className="divide-line border-line divide-y border-y">
              {LIFECYCLE.map((s, i) => (
                <li key={s.stage} className="flex h-10 items-center gap-3 text-[13px]">
                  <span className={s.available ? "text-accent" : "text-fg-muted"}>
                    {(() => {
                      const Icon = STAGE_ICONS[i] ?? STAGE_ICONS[0];
                      return <Icon size={18} />;
                    })()}
                  </span>
                  <span className="text-fg-2 flex-1">{s.label}</span>
                  <span className="text-fg-muted inline-flex items-center gap-1.5 font-mono text-xs">
                    <StatusIcon status={s.available ? "success" : "idle"} />
                    {s.available ? "available" : `planned – M${s.milestone}`}
                  </span>
                </li>
              ))}
            </ol>
          </Section>
        </div>
      </div>
    </>
  );
}

function Stat({ label, value, sub, mono }: { label: string; value: string; sub: string; mono?: boolean }) {
  return (
    <div className="px-0 py-5 sm:px-6 sm:first:pl-0">
      <dt className="text-fg-muted text-xs font-medium">{label}</dt>
      <dd className={mono ? "mt-1.5 font-mono text-lg" : "mt-1 text-2xl font-semibold tabular-nums"}>
        {value}
      </dd>
      <dd className="text-fg-muted mt-0.5 text-xs">{sub}</dd>
    </div>
  );
}
