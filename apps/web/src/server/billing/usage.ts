import { db } from "@/server/db/client";
import { usageEvents } from "@/server/db/schema";

export async function recordUsage(organizationId: string, metric: string, userId?: string, quantity = 1) {
  await db()
    .insert(usageEvents)
    .values({ organizationId, metric, userId: userId ?? null, quantity });
}
