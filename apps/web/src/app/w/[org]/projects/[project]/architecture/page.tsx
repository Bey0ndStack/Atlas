import { ArchitectureWorkspace } from "@/components/architecture/architecture-workspace";
import { Alert } from "@/components/ui/primitives";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject } from "@/server/projects/service";
import { can } from "@/server/tenancy/permissions";

export const metadata = { title: "Architecture" };

export default async function ArchitecturePage({
  params,
}: {
  params: Promise<{ org: string; project: string }>;
}) {
  const { org, project: slug } = await params;
  const user = await requireUser();
  const { ctx, project } = await orNotFound(getProject(actorFrom(user), org, slug));
  if (!process.env.ATLAS_API_URL) {
    return (
      <Alert tone="warning" title="Atlas API not connected">
        Architecture alternatives run in the Atlas API service. Set ATLAS_API_URL for the web app to enable
        them.
      </Alert>
    );
  }
  return (
    <ArchitectureWorkspace
      org={ctx.organizationSlug}
      project={project.slug}
      canEdit={can(ctx.role, "project:update")}
    />
  );
}
