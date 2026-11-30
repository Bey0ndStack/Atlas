import { and, eq, gt, lt } from "drizzle-orm";
import { db } from "@/server/db/client";
import { sessions, users, type User } from "@/server/db/schema";
import { generateToken, hashToken } from "./crypto";

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/** Only touch last_seen/expiry at most once per hour to avoid a write per request. */
const REFRESH_AFTER_MS = 60 * 60 * 1000;

export async function createSession(userId: string, userAgent?: string | null) {
  const token = generateToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db()
    .insert(sessions)
    .values({ tokenHash: hashToken(token), userId, expiresAt, userAgent: userAgent?.slice(0, 255) ?? null });
  return { token, expiresAt };
}

export type SessionUser = Pick<User, "id" | "email" | "name" | "emailVerifiedAt" | "status">;

export async function getSessionUser(token: string): Promise<SessionUser | null> {
  const now = new Date();
  const [row] = await db()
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
  if (!row || row.status !== "ACTIVE") return null;

  if (now.getTime() - row.lastSeenAt.getTime() > REFRESH_AFTER_MS) {
    await db()
      .update(sessions)
      .set({ lastSeenAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_MS) })
      .where(eq(sessions.id, row.sessionId));
  }
  const { sessionId: _s, lastSeenAt: _l, ...user } = row;
  return user;
}

export async function deleteSession(token: string) {
  await db()
    .delete(sessions)
    .where(eq(sessions.tokenHash, hashToken(token)));
}

export async function deleteAllSessions(userId: string) {
  await db().delete(sessions).where(eq(sessions.userId, userId));
}

export async function purgeExpiredSessions() {
  await db().delete(sessions).where(lt(sessions.expiresAt, new Date()));
}
