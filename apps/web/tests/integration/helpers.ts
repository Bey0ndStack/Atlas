import { desc, eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { devMailMessages, memberships, organizations, users } from "@/server/db/schema";
import { registerUser, verifyEmail } from "@/server/auth/service";
import type { Actor } from "@/server/tenancy/access";

let n = 0;

/** Latest token from the dev outbox for an address (what a user would click). */
export async function lastMailToken(to: string): Promise<string> {
  const [m] = await db()
    .select()
    .from(devMailMessages)
    .where(eq(devMailMessages.to, to))
    .orderBy(desc(devMailMessages.createdAt))
    .limit(1);
  const match = m?.text.match(/token=([A-Za-z0-9_%-]+)/);
  if (!match) throw new Error(`no token mail for ${to}`);
  return decodeURIComponent(match[1]!);
}

export async function newVerifiedUser(name = `User ${++n}`) {
  const email = `${name.toLowerCase().replace(/\W+/g, ".")}.${n}@example.com`;
  const { userId, organizationSlug } = await registerUser({ name, email, password: "correct-horse-1" });
  await verifyEmail(await lastMailToken(email));
  const actor: Actor = { userId, emailVerified: true };
  return { userId, email, organizationSlug, actor };
}

export async function addMember(
  organizationSlug: string,
  userId: string,
  role: "ADMIN" | "MEMBER" | "VIEWER",
) {
  const [org] = await db().select().from(organizations).where(eq(organizations.slug, organizationSlug));
  await db().insert(memberships).values({ organizationId: org!.id, userId, role });
}

export async function userRow(id: string) {
  const [u] = await db().select().from(users).where(eq(users.id, id));
  return u!;
}
