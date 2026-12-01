import { RulesRegistry } from "@/components/rules/rules-registry";
import { Alert } from "@/components/ui/primitives";
import { PageHeader } from "@/components/workspace/page-header";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { can } from "@/server/tenancy/permissions";
import { requireAccess } from "@/server/tenancy/access";

export const metadata = { title: "Rules" };

export default async function RulesPage({ params }: { params: Promise<{ org: string }> }) {
  const { org } = await params;
  const user = await requireUser();
  const ctx = await orNotFound(requireAccess(actorFrom(user), org, "org:read"));
  return (
    <>
      <PageHeader
        title="Rule registry"
        description="Every deterministic check Atlas runs on an architecture, with the evidence it needs and how to resolve it. AI never decides whether a rule passes."
      />
      {process.env.ATLAS_API_URL ? (
        <RulesRegistry org={ctx.organizationSlug} canManage={can(ctx.role, "org:update")} />
      ) : (
        <Alert tone="warning" title="Atlas API not connected">
          Set ATLAS_API_URL for the web app to load rules.
        </Alert>
      )}
    </>
  );
}
