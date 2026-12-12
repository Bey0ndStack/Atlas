import { Card } from "@/components/ui/card";
import { ActivityFeed } from "@/components/workspace/activity-feed";
import { actorFrom, requireUser } from "@/server/auth/current";
import { orNotFound } from "@/server/pages";
import { getProject, getProjectActivity } from "@/server/projects/service";

export const metadata = { title: "Activity" };

/** The whole history of a project, grouped by day. The overview only shows the latest few events. */
export default async function ProjectActivityPage({
  params,
}: {
  params: Promise<{ org: string; project: string }>;
}) {
  const { org, project: projectSlug } = await params;
  const user = await requireUser();
  const { ctx, project } = await orNotFound(getProject(actorFrom(user), org, projectSlug));
  const activity = await getProjectActivity(ctx, project.id, 200);
  return (
    <div className="max-w-3xl">
      <Card title="Activity" aria-label="Project activity">
        <ActivityFeed items={activity} />
      </Card>
      {activity.length >= 200 ? (
        <p className="text-fg-muted mt-3 text-xs">Showing the latest 200 events.</p>
      ) : null}
    </div>
  );
}
