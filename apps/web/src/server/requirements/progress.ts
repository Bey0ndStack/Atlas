import { and, desc, eq } from "drizzle-orm";
import { requirementsRevisions } from "@atlas/db";
import { requirementsIrSchema, requirementsProgress } from "@atlas/domain";
import { db } from "@/server/db/client";
import type { TenantContext } from "@/server/tenancy/access";

/** Real stage progress for the stepper: share of critical requirements confirmed (tenant-filtered). */
export async function getRequirementsProgress(ctx: TenantContext, projectId: string): Promise<number> {
  const [row] = await db()
    .select({ ir: requirementsRevisions.ir })
    .from(requirementsRevisions)
    .where(
      and(
        eq(requirementsRevisions.organizationId, ctx.organizationId),
        eq(requirementsRevisions.projectId, projectId),
      ),
    )
    .orderBy(desc(requirementsRevisions.revision))
    .limit(1);
  if (!row) return 0;
  const parsed = requirementsIrSchema.safeParse(row.ir);
  return parsed.success ? requirementsProgress(parsed.data) : 0;
}
