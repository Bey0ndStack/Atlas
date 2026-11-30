import { count, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { createSession, getSessionUser } from "@/server/auth/sessions";
import {
  authenticate,
  changePassword,
  registerUser,
  requestPasswordReset,
  resetPassword,
  verifyEmail,
} from "@/server/auth/service";
import { db } from "@/server/db/client";
import {
  devMailMessages,
  memberships,
  organizations,
  sessions,
  verificationTokens,
} from "@/server/db/schema";
import { AuthError, ConflictError, ValidationError } from "@/server/errors";
import { lastMailToken, newVerifiedUser, userRow } from "./helpers";

describe("registration", () => {
  it("creates the user, a personal workspace with OWNER role, and sends a verification email", async () => {
    const { userId, organizationSlug } = await registerUser({
      name: "Ada Lovelace",
      email: " Ada@Example.com ",
      password: "analytical-engine-1",
    });
    const u = await userRow(userId);
    expect(u.email).toBe("ada@example.com");
    expect(u.passwordHash).not.toContain("analytical");
    expect(u.emailVerifiedAt).toBeNull();

    const [org] = await db().select().from(organizations).where(eq(organizations.slug, organizationSlug));
    expect(org).toMatchObject({ kind: "PERSONAL", planKey: "community", name: "Ada's workspace" });
    const [m] = await db().select().from(memberships).where(eq(memberships.userId, userId));
    expect(m?.role).toBe("OWNER");

    const mails = await db().select().from(devMailMessages);
    expect(mails).toHaveLength(1);
    expect(mails[0]!.text).toContain("http://atlas.test/verify-email?token=");
  });

  it("rejects duplicate emails case-insensitively", async () => {
    await registerUser({ name: "A", email: "dup@example.com", password: "password-123" });
    await expect(
      registerUser({ name: "B", email: "DUP@example.com", password: "password-123" }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("returns field errors for invalid input", async () => {
    const err = await registerUser({ name: "", email: "nope", password: "short" }).catch((e) => e);
    expect(err).toBeInstanceOf(ValidationError);
    expect(Object.keys(err.fieldErrors).sort()).toEqual(["email", "name", "password"]);
  });
});

describe("email verification", () => {
  it("verifies once; tokens are single-use and stored hashed", async () => {
    const { userId } = await registerUser({ name: "V", email: "v@example.com", password: "password-123" });
    const token = await lastMailToken("v@example.com");
    const [row] = await db().select().from(verificationTokens).where(eq(verificationTokens.userId, userId));
    expect(row!.tokenHash).not.toBe(token);

    await verifyEmail(token);
    expect((await userRow(userId)).emailVerifiedAt).toBeInstanceOf(Date);
    await expect(verifyEmail(token)).rejects.toBeInstanceOf(ValidationError);
  });

  it("rejects expired tokens", async () => {
    const { userId } = await registerUser({ name: "E", email: "e@example.com", password: "password-123" });
    const token = await lastMailToken("e@example.com");
    await db()
      .update(verificationTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(verificationTokens.userId, userId));
    await expect(verifyEmail(token)).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("login & sessions", () => {
  it("authenticates with the right password only, with the same error for unknown emails", async () => {
    const { userId, email } = await newVerifiedUser("Login User");
    await expect(authenticate({ email, password: "correct-horse-1" })).resolves.toEqual({ userId });
    const wrong = await authenticate({ email, password: "wrong-password-1" }).catch((e) => e);
    const unknown = await authenticate({ email: "nobody@example.com", password: "wrong-password-1" }).catch(
      (e) => e,
    );
    expect(wrong).toBeInstanceOf(AuthError);
    expect(unknown).toBeInstanceOf(AuthError);
    expect(wrong.message).toBe(unknown.message);
  });

  it("resolves a session token to its user and stores only the hash", async () => {
    const { userId } = await newVerifiedUser();
    const { token } = await createSession(userId, "vitest");
    expect((await getSessionUser(token))?.id).toBe(userId);
    const [s] = await db().select().from(sessions).where(eq(sessions.userId, userId));
    expect(s!.tokenHash).not.toBe(token);
    expect(await getSessionUser("not-a-real-token")).toBeNull();
  });

  it("ignores expired sessions", async () => {
    const { userId } = await newVerifiedUser();
    const { token } = await createSession(userId);
    await db()
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 1) })
      .where(eq(sessions.userId, userId));
    expect(await getSessionUser(token)).toBeNull();
  });
});

describe("password reset", () => {
  it("does not reveal whether an account exists", async () => {
    await expect(requestPasswordReset({ email: "ghost@example.com" })).resolves.toBeUndefined();
    const [{ n }] = (await db().select({ n: count() }).from(devMailMessages)) as [{ n: number }];
    expect(n).toBe(0);
  });

  it("resets the password, revokes all sessions, and invalidates older reset links", async () => {
    const { userId, email } = await newVerifiedUser("Reset User");
    const { token: sessionToken } = await createSession(userId);
    await requestPasswordReset({ email });
    const first = await lastMailToken(email);
    await requestPasswordReset({ email });
    const second = await lastMailToken(email);

    await expect(resetPassword({ token: first, password: "brand-new-pass-2" })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await resetPassword({ token: second, password: "brand-new-pass-2" });

    expect(await getSessionUser(sessionToken)).toBeNull();
    await expect(authenticate({ email, password: "correct-horse-1" })).rejects.toBeInstanceOf(AuthError);
    await expect(authenticate({ email, password: "brand-new-pass-2" })).resolves.toEqual({ userId });
    await expect(resetPassword({ token: second, password: "another-pass-3" })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("change password requires the current password and revokes sessions", async () => {
    const { userId, email } = await newVerifiedUser();
    const { token } = await createSession(userId);
    await expect(changePassword(userId, "wrong", "new-password-9")).rejects.toBeInstanceOf(ValidationError);
    await changePassword(userId, "correct-horse-1", "new-password-9");
    expect(await getSessionUser(token)).toBeNull();
    await expect(authenticate({ email, password: "new-password-9" })).resolves.toEqual({ userId });
  });
});
