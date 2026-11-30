import { and, eq, gt, isNull } from "drizzle-orm";
import { randomSuffix, slugify } from "@/lib/slug";
import { recordActivity } from "@/server/audit/activity";
import { db } from "@/server/db/client";
import { memberships, organizations, users, verificationTokens } from "@/server/db/schema";
import { env } from "@/server/env";
import { AuthError, ConflictError, NotFoundError, ValidationError } from "@/server/errors";
import { sendMail } from "@/server/mail/mailer";
import { parseOrThrow } from "@/server/validation";
import { dummyPasswordHash, generateToken, hashPassword, hashToken, verifyPassword } from "./crypto";
import { deleteAllSessions } from "./sessions";
import {
  loginSchema,
  nameSchema,
  passwordSchema,
  registerSchema,
  resetRequestSchema,
  resetSchema,
} from "./validation";

const VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;

type Purpose = "EMAIL_VERIFICATION" | "PASSWORD_RESET";

async function issueToken(userId: string, purpose: Purpose, ttlMs: number) {
  const token = generateToken();
  // Only one live token per purpose: older unused ones are invalidated.
  await db()
    .update(verificationTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(verificationTokens.userId, userId),
        eq(verificationTokens.purpose, purpose),
        isNull(verificationTokens.usedAt),
      ),
    );
  await db()
    .insert(verificationTokens)
    .values({ userId, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + ttlMs) });
  return token;
}

/** Atomically consumes a token. Returns the owning user id, or throws if invalid/expired/used. */
async function consumeToken(token: string, purpose: Purpose): Promise<string> {
  const [row] = await db()
    .update(verificationTokens)
    .set({ usedAt: new Date() })
    .where(
      and(
        eq(verificationTokens.tokenHash, hashToken(token)),
        eq(verificationTokens.purpose, purpose),
        isNull(verificationTokens.usedAt),
        gt(verificationTokens.expiresAt, new Date()),
      ),
    )
    .returning({ userId: verificationTokens.userId });
  if (!row) throw new ValidationError("This link is invalid or has expired. Request a new one.");
  return row.userId;
}

async function sendVerificationEmail(userId: string, email: string, name: string) {
  const token = await issueToken(userId, "EMAIL_VERIFICATION", VERIFY_TTL_MS);
  const link = `${env().APP_URL}/verify-email?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: "Verify your Atlas email address",
    text: `Hi ${name},\n\nConfirm your email address to start designing with Atlas:\n\n${link}\n\nThis link expires in 24 hours. If you did not create an account, ignore this email.\n\n— Atlas by BeyondStack`,
  });
}

export async function registerUser(raw: unknown) {
  const input = parseOrThrow(registerSchema, raw);
  const passwordHash = await hashPassword(input.password);

  const result = await db().transaction(async (tx) => {
    const existing = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, input.email))
      .limit(1);
    if (existing.length)
      throw new ConflictError("An account with this email already exists. Sign in instead.");

    const [user] = await tx
      .insert(users)
      .values({ email: input.email, name: input.name, passwordHash })
      .returning({ id: users.id });
    const [org] = await tx
      .insert(organizations)
      .values({
        name: `${input.name.split(" ")[0]}'s workspace`,
        slug: `${slugify(input.name, 24)}-${randomSuffix()}`,
        kind: "PERSONAL",
      })
      .returning({ id: organizations.id, slug: organizations.slug });
    await tx.insert(memberships).values({ userId: user!.id, organizationId: org!.id, role: "OWNER" });
    await recordActivity(
      { organizationId: org!.id, actorUserId: user!.id, action: "user.registered", metadata: {} },
      tx,
    );
    return { userId: user!.id, organizationSlug: org!.slug };
  });

  await sendVerificationEmail(result.userId, input.email, input.name);
  return result;
}

export async function resendVerification(userId: string) {
  const [user] = await db().select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new NotFoundError("User");
  if (user.emailVerifiedAt) return { alreadyVerified: true };
  await sendVerificationEmail(user.id, user.email, user.name);
  return { alreadyVerified: false };
}

export async function verifyEmail(token: string) {
  const userId = await consumeToken(token, "EMAIL_VERIFICATION");
  await db().update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
  return { userId };
}

export async function authenticate(raw: unknown) {
  const input = parseOrThrow(loginSchema, raw);
  const [user] = await db().select().from(users).where(eq(users.email, input.email)).limit(1);
  const ok = await verifyPassword(input.password, user?.passwordHash ?? (await dummyPasswordHash()));
  if (!user || !user.passwordHash || !ok) throw new AuthError();
  if (user.status !== "ACTIVE") throw new AuthError("This account is suspended");
  return { userId: user.id };
}

/** Always succeeds from the caller's perspective, so it cannot be used to discover accounts. */
export async function requestPasswordReset(raw: unknown) {
  const input = parseOrThrow(resetRequestSchema, raw);
  const [user] = await db().select().from(users).where(eq(users.email, input.email)).limit(1);
  if (!user || user.status !== "ACTIVE") return;
  const token = await issueToken(user.id, "PASSWORD_RESET", RESET_TTL_MS);
  const link = `${env().APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: user.email,
    subject: "Reset your Atlas password",
    text: `Hi ${user.name},\n\nUse this link to choose a new password:\n\n${link}\n\nIt expires in 1 hour and can be used once. If you did not ask for this, you can ignore this email.\n\n— Atlas by BeyondStack`,
  });
}

/** Sets a new password, signs out every session, and marks the email verified (inbox access proven). */
export async function resetPassword(raw: unknown) {
  const input = parseOrThrow(resetSchema, raw);
  const userId = await consumeToken(input.token, "PASSWORD_RESET");
  const passwordHash = await hashPassword(input.password);
  const [user] = await db()
    .update(users)
    .set({ passwordHash })
    .where(eq(users.id, userId))
    .returning({ emailVerifiedAt: users.emailVerifiedAt });
  if (!user?.emailVerifiedAt) {
    await db().update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId));
  }
  await deleteAllSessions(userId);
  return { userId };
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const next = parseOrThrow(passwordSchema, newPassword, "newPassword");
  const [user] = await db().select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user?.passwordHash || !(await verifyPassword(currentPassword, user.passwordHash))) {
    throw new ValidationError("Current password is incorrect", { currentPassword: ["Incorrect password"] });
  }
  await db()
    .update(users)
    .set({ passwordHash: await hashPassword(next) })
    .where(eq(users.id, userId));
  await deleteAllSessions(userId);
}

export async function updateProfile(userId: string, name: unknown) {
  const parsed = parseOrThrow(nameSchema, name, "name");
  await db().update(users).set({ name: parsed }).where(eq(users.id, userId));
}
