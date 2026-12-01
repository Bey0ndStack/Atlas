import { db, type Database } from "@/server/db/client";
import { activityEvents } from "@/server/db/schema";

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type ActivityInput = {
  organizationId: string;
  projectId?: string | null;
  actorUserId?: string | null;
  action: string;
  /** Never put secrets or raw user content here; this is shown in project history. */
  metadata?: Record<string, unknown>;
};

export async function recordActivity(input: ActivityInput, tx?: Tx | Database) {
  await (tx ?? db()).insert(activityEvents).values({
    organizationId: input.organizationId,
    projectId: input.projectId ?? null,
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    metadata: input.metadata ?? {},
  });
}
