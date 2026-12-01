import { createHash } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { memberships, organizations, sessions, users } from "./schema";

/**
 * Identity and tenancy queries shared by apps/web and apps/api (ADR-0012), so session validation and
 * membership resolution cannot drift between the two apps.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- accepts any schema-typed Drizzle client
type Db = NodePgDatabase<any>;

export const SESSION_COOKIE = "atlas_session";

/** Session and verification tokens are stored only as SHA-256 hex hashes. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export type SessionUserRow = {
  sessionId: string;
  lastSeenAt: Date;
  id: string;
  email: string;
  name: string;
  emailVerifiedAt: Date | null;
  status: "ACTIVE" | "SUSPENDED";
};

/** Finds the user for a raw session token if the session exists and has not expired. */
export async function findSessionUser(
  db: Db,
  token: string,
  now = new Date(),
): Promise<SessionUserRow | null> {
  const [row] = await db
    .select({
      sessionId: sessions.id,
      lastSeenAt: sessions.lastSeenAt,
      id: users.id,
      email: users.email,
      name: users.name,
      emailVerifiedAt: users.emailVerifiedAt,
      status: users.status,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, now)))
    .limit(1);
  return row ?? null;
}

export type MembershipRow = {
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  organizationKind: "PERSONAL" | "TEAM";
  planKey: string;
  role: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER";
};

/** Resolves a user's membership in an organization by slug; null when not a member (callers answer 404). */
export async function findMembershipBySlug(
  db: Db,
  userId: string,
  organizationSlug: string,
): Promise<MembershipRow | null> {
  const [row] = await db
    .select({
      organizationId: organizations.id,
      organizationSlug: organizations.slug,
      organizationName: organizations.name,
      organizationKind: organizations.kind,
      planKey: organizations.planKey,
      role: memberships.role,
    })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(and(eq(memberships.userId, userId), eq(organizations.slug, organizationSlug)))
    .limit(1);
  return row ?? null;
}
