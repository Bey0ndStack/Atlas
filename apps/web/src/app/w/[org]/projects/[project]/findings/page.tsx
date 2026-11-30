import { FindingsPage } from "@/components/findings/findings-page";
import { Alert, Section } from "@/components/ui/primitives";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject } from "@/server/projects/service";
import { can } from "@/server/tenancy/permissions";

export const metadata = { title: "Findings" };

export default async function ProjectFindingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ org: string; project: string }>;
  searchParams: Promise<{ v?: string }>;
}) {
  const { org, project: slug } = await params;
  const { v } = await searchParams;
  const user = await requireUser();
  const { ctx, project } = await orNotFound(getProject(actorFrom(user), org, slug));
  return (
    <Section
      title="Findings"
      description="Deterministic results of the rule registry for this architecture. Rules decide; documentation and AI only explain."
    >
      {process.env.ATLAS_API_URL ? (
        <FindingsPage
          org={ctx.organizationSlug}
          project={project.slug}
          canEdit={can(ctx.role, "project:update")}
          requested={v && /^\d+$/.test(v) ? Number(v) : null}
        />
      ) : (
        <Alert tone="warning" title="Atlas API not connected">
          Set ATLAS_API_URL for the web app to load findings.
        </Alert>
      )}
    </Section>
  );
}
