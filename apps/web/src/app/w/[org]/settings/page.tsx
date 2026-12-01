import type { ReactNode } from "react";
import { TierBadge } from "@/components/ui/badges";
import { PageHeader } from "@/components/workspace/page-header";
import { getPlan } from "@/server/billing/plans";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { listProjects } from "@/server/projects/service";
import { PasswordForm, ProfileForm } from "./settings-forms";

export const metadata = { title: "Settings" };

/** Spec §6 settings: two-column rows (label + description left, control right) separated by dividers. */
function Row({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="grid gap-4 py-8 md:grid-cols-[280px_minmax(0,1fr)] md:gap-12">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-fg-2 mt-1 text-[13px]">{description}</p>
      </div>
      <div className="max-w-lg">{children}</div>
    </div>
  );
}

export default async function SettingsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const user = await requireUser();
  const { ctx, projects } = await orNotFound(listProjects(actorFrom(user), org));
  const plan = getPlan(ctx.planKey);

  return (
    <>
      <PageHeader title="Settings" description="Your profile, security and workspace plan." />
      <div className="divide-line -mt-8 divide-y">
        <Row title="Profile" description="Your name as teammates will see it.">
          <ProfileForm name={user.name} email={user.email} />
        </Row>
        <Row title="Password" description="Changing your password signs out all other sessions.">
          <PasswordForm />
        </Row>
        <Row
          title="Workspace plan"
          description="Billing isn’t enabled yet. Every workspace is on the Community plan during early access."
        >
          <dl className="divide-line border-line divide-y rounded-lg border text-[13px]">
            {(
              [
                ["Workspace", <span key="w">{ctx.organizationName}</span>],
                [
                  "Your role",
                  <span key="r" className="font-mono text-xs">
                    {ctx.role.toLowerCase()}
                  </span>,
                ],
                ["Plan", <TierBadge key="p" planKey={plan.key} name={plan.name} />],
                [
                  "Active projects",
                  <span key="a" className="font-mono text-xs">
                    {projects.length} / {plan.limits.activeProjects ?? "∞"}
                  </span>,
                ],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="flex h-11 items-center justify-between px-4">
                <dt className="text-fg-muted">{k}</dt>
                <dd className="text-fg">{v}</dd>
              </div>
            ))}
          </dl>
        </Row>
      </div>
    </>
  );
}
