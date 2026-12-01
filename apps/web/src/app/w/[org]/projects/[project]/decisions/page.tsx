import { DecisionLog } from "@/components/architecture/decision-log";
import { Alert, Section } from "@/components/ui/primitives";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject } from "@/server/projects/service";
import { can } from "@/server/tenancy/permissions";

export const metadata = { title: "Decisions" };

export default async function DecisionsPage({
  params,
}: {
  params: Promise<{ org: string; project: string }>;
}) {
  const { org, project: slug } = await params;
  const user = await requireUser();
  const { ctx, project } = await orNotFound(getProject(actorFrom(user), org, slug));
  return (
    <Section
      title="Decision log"
      description="Every architecture decision with who made it, when and why. Nothing here is edited or deleted."
    >
      {process.env.ATLAS_API_URL ? (
        <DecisionLog
          org={ctx.organizationSlug}
          project={project.slug}
          canComment={can(ctx.role, "project:read")}
        />
      ) : (
        <Alert tone="warning" title="Atlas API not connected">
          Set ATLAS_API_URL for the web app to load the decision log.
        </Alert>
      )}
    </Section>
  );
}
