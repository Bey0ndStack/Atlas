import Link from "next/link";
import { Card } from "@/components/ui/primitives";
import { PageHeader } from "@/components/workspace/page-header";
import { getPlan, isWithinLimit } from "@/server/billing/plans";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { listProjects } from "@/server/projects/service";
import { CreateProjectForm } from "../project-forms";

export const metadata = { title: "New project" };

export default async function NewProjectPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const user = await requireUser();
  const { ctx, projects } = await orNotFound(listProjects(actorFrom(user), org));
  const plan = getPlan(ctx.planKey);
  const disabledReason = !user.emailVerifiedAt
    ? "Verify your email address before creating projects."
    : !isWithinLimit(ctx.planKey, "activeProjects", projects.length)
      ? `The ${plan.name} plan allows ${plan.limits.activeProjects} active projects. Archive one to create another.`
      : undefined;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link href={`/w/${ctx.organizationSlug}/projects`} className="hover:text-foreground">
            ← Projects
          </Link>
        }
        title="New project"
        description="Name the system you want to design. You can change these details later."
      />
      <Card className="max-w-2xl p-6">
        <CreateProjectForm orgSlug={ctx.organizationSlug} disabledReason={disabledReason} />
      </Card>
    </>
  );
}
