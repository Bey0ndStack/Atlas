import { Suspense } from "react";
import { DesignerLazy } from "@/components/designer/designer-lazy";
import "@/components/designer/designer.css";
import { Alert } from "@/components/ui/primitives";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject } from "@/server/projects/service";
import { can } from "@/server/tenancy/permissions";

export const metadata = { title: "Designer" };

export default async function DesignPage({ params }: { params: Promise<{ org: string; project: string }> }) {
  const { org, project: slug } = await params;
  const user = await requireUser();
  const { ctx, project } = await orNotFound(getProject(actorFrom(user), org, slug));
  if (!process.env.ATLAS_API_URL) {
    return (
      <Alert tone="warning" title="Atlas API not connected">
        The designer saves through the Atlas API service. Set ATLAS_API_URL for the web app to enable it.
      </Alert>
    );
  }
  return (
    <Suspense>
      <DesignerLazy
        org={ctx.organizationSlug}
        project={project.slug}
        canEdit={can(ctx.role, "project:update")}
      />
    </Suspense>
  );
}
