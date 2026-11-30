import { findMembershipBySlug } from "@atlas/db";
import { asc, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { memberships, organizations, type MembershipRoleValue } from "@/server/db/schema";
import { ForbiddenError, NotFoundError } from "@/server/errors";
import { can, type Action } from "./permissions";

export type Actor = { userId: string; emailVerified: boolean };

export type TenantContext = {
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  organizationKind: "PERSONAL" | "TEAM";
  planKey: string;
  role: MembershipRoleValue;
  actor: Actor;
};

/**
 * The single entry point for tenant access. Every tenant-scoped service call starts here.
 * Non-members get NotFound (not Forbidden) so they cannot probe which organizations exist.
 */
export async function requireAccess(
  actor: Actor,
  organizationSlug: string,
  action: Action,
): Promise<TenantContext> {
  // Same membership query as the NestJS tenant guard (ADR-0012).
  const row = await findMembershipBySlug(db(), actor.userId, organizationSlug);
  if (!row) throw new NotFoundError("Workspace");
  if (!can(row.role, action)) throw new ForbiddenError();
  return { ...row, actor };
}

export async function listUserOrganizations(userId: string) {
  return db()
    .select({
      id: organizations.id,
      slug: organizations.slug,
      name: organizations.name,
      kind: organizations.kind,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(memberships.userId, userId))
    .orderBy(asc(memberships.createdAt));
}
