import { Card, CardHeader } from "@/components/ui/primitives";
import { PageHeader } from "@/components/workspace/page-header";
import { getPlan } from "@/server/billing/plans";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { listProjects } from "@/server/projects/service";
import { PasswordForm, ProfileForm } from "./settings-forms";

export const metadata = { title: "Settings" };

export default async function SettingsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const user = await requireUser();
  const { ctx, projects } = await orNotFound(listProjects(actorFrom(user), org));
  const plan = getPlan(ctx.planKey);

  return (
    <>
      <PageHeader title="Settings" description="Your profile, security and workspace plan." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Profile" />
          <div className="p-5">
            <ProfileForm name={user.name} email={user.email} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Password" description="Changing your password signs out all other sessions." />
          <div className="p-5">
            <PasswordForm />
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader
            title="Workspace plan"
            description="Billing is not enabled yet. Every workspace is on the Community plan during early access."
          />
          <dl className="grid gap-4 p-5 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-muted-foreground">Workspace</dt>
              <dd className="font-semibold">{ctx.organizationName}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Your role</dt>
              <dd className="font-mono font-semibold">{ctx.role.toLowerCase()}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Plan</dt>
              <dd className="font-semibold">{plan.name}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Active projects</dt>
              <dd className="font-semibold tabular-nums">
                {projects.length} / {plan.limits.activeProjects ?? "∞"}
              </dd>
            </div>
          </dl>
        </Card>
      </div>
    </>
  );
}
