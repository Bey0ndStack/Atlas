import { Card } from "@/components/ui/card";
import { can } from "@/server/tenancy/permissions";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject } from "@/server/projects/service";
import { ArchiveProjectForm, EditProjectForm } from "../../project-forms";

export const metadata = { title: "Project settings" };

/** Details and archiving moved here from the overview so the overview stays about the work. */
export default async function ProjectSettingsPage({
  params,
}: {
  params: Promise<{ org: string; project: string }>;
}) {
  const { org, project: projectSlug } = await params;
  const user = await requireUser();
  const { ctx, project } = await orNotFound(getProject(actorFrom(user), org, projectSlug));
  const archived = Boolean(project.archivedAt);

  return (
    <div className="max-w-2xl space-y-6">
      {archived ? (
        <p className="text-fg-2 border-line border-l-2 pl-3 text-[13px]">
          This project is archived and read-only until restored. Its history is preserved.
        </p>
      ) : null}

      <Card title="Details">
        <EditProjectForm
          orgSlug={ctx.organizationSlug}
          projectId={project.id}
          name={project.name}
          description={project.description}
          readOnly={archived || !can(ctx.role, "project:update")}
        />
      </Card>

      {can(ctx.role, "project:archive") ? (
        <Card title={archived ? "Restore project" : "Archive project"} className="border-danger/30">
          <p className="text-fg-2 mb-4 text-[13px]">
            {archived
              ? "Make this project active and editable again."
              : "Archived projects are read-only and don’t count toward your plan’s limit. Nothing is deleted."}
          </p>
          <ArchiveProjectForm orgSlug={ctx.organizationSlug} projectId={project.id} archived={archived} />
        </Card>
      ) : null}
    </div>
  );
}
