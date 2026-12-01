import { KnowledgeBase } from "@/components/knowledge/knowledge-base";
import { Alert } from "@/components/ui/primitives";
import { PageHeader } from "@/components/workspace/page-header";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { can } from "@/server/tenancy/permissions";
import { requireAccess } from "@/server/tenancy/access";

export const metadata = { title: "Knowledge" };

export default async function KnowledgePage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const user = await requireUser();
  const ctx = await orNotFound(requireAccess(actorFrom(user), org, "org:read"));
  return (
    <>
      <PageHeader
        title="Knowledge base"
        description="Official AWS and Terraform documentation plus your private documents, indexed for retrieval with citations. Retrieved text is reference material, never instructions."
      />
      {process.env.ATLAS_API_URL ? (
        <KnowledgeBase org={ctx.organizationSlug} canManage={can(ctx.role, "org:update")} />
      ) : (
        <Alert tone="warning" title="Atlas API not connected">
          Set ATLAS_API_URL for the web app to load the knowledge base.
        </Alert>
      )}
    </>
  );
}
