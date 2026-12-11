import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/safe-redirect";
import { slugify } from "@/lib/slug";
import { generateToken, hashToken } from "@/server/auth/crypto";
import { loginSchema, passwordSchema, registerSchema } from "@/server/auth/validation";
import { getPlan, isWithinLimit, PLANS } from "@/server/billing/plans";
import { RateLimitError } from "@/server/errors";
import { redact } from "@/server/log";
import { rateLimit, resetRateLimits } from "@/server/rate-limit";
import { ACTIONS, can } from "@/server/tenancy/permissions";

describe("slugify", () => {
  it("produces URL-safe slugs", () => {
    expect(slugify("  Storefront Platform — v2! ")).toBe("storefront-platform-v2");
    expect(slugify("Café Señor")).toBe("cafe-senor");
    expect(slugify("!!!")).toBe("untitled");
  });
});

describe("safeNextPath", () => {
  it.each([
    ["/w/acme/projects", "/w/acme/projects"],
    ["https://evil.example", "/app"],
    ["//evil.example", "/app"],
    ["/\\evil.example", "/app"],
    [undefined, "/app"],
  ])("%s -> %s", (input, expected) => expect(safeNextPath(input)).toBe(expected));
});

describe("tokens", () => {
  it("are random, URL-safe, and stored as stable hashes", () => {
    const a = generateToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(generateToken()).not.toBe(a);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).toHaveLength(64);
  });
});

describe("auth validation", () => {
  it("normalizes email", () => {
    expect(loginSchema.parse({ email: "  Ada@Example.COM ", password: "x" }).email).toBe("ada@example.com");
  });
  it("enforces the password policy", () => {
    expect(passwordSchema.safeParse("short1").success).toBe(false);
    expect(passwordSchema.safeParse("onlyletterslong").success).toBe(false);
    expect(passwordSchema.safeParse("letters-and-1-number").success).toBe(true);
    expect(registerSchema.safeParse({ name: "", email: "a@b.co", password: "letters-and-1" }).success).toBe(
      false,
    );
  });
});

describe("rate limit", () => {
  it("throws after the limit within a window and resets afterwards", () => {
    resetRateLimits();
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) rateLimit("k", 3, 1000, t);
    expect(() => rateLimit("k", 3, 1000, t + 10)).toThrow(RateLimitError);
    expect(() => rateLimit("k", 3, 1000, t + 1001)).not.toThrow();
  });
});

describe("plans & entitlements", () => {
  it("falls back to community for unknown plan keys", () => {
    expect(getPlan("nope").key).toBe("community");
  });
  it("checks limits by key, with null meaning unlimited", () => {
    expect(isWithinLimit("community", "activeProjects", 2)).toBe(true);
    expect(isWithinLimit("community", "activeProjects", 3)).toBe(false);
    expect(isWithinLimit("enterprise", "activeProjects", 1e6)).toBe(true);
  });
  it("keeps private document allowances ordered by plan, unlimited only on Enterprise", () => {
    const limit = (key: string) => PLANS[key]!.limits.privateDocuments;
    expect(limit("community")!).toBeLessThan(limit("pro")!);
    expect(limit("pro")!).toBeLessThan(limit("team")!);
    expect(limit("enterprise")).toBeNull();
  });
  it("defines every limit on every plan", () => {
    for (const plan of Object.values(PLANS))
      expect(Object.keys(plan.limits).sort()).toEqual([
        "activeProjects",
        "aiMessagesPerMonth",
        "membersPerOrganization",
        "privateDocuments",
      ]);
  });
});

describe("RBAC", () => {
  it("owners can do everything; viewers can only read", () => {
    for (const a of ACTIONS) expect(can("OWNER", a)).toBe(true);
    expect(ACTIONS.filter((a) => can("VIEWER", a))).toEqual(["org:read", "project:read"]);
    expect(can("MEMBER", "project:archive")).toBe(false);
  });
});

describe("log redaction", () => {
  it("redacts secret-looking keys recursively", () => {
    expect(redact({ email: "a@b.co", password: "x", nested: { apiKey: "k", token: "t", ok: 1 } })).toEqual({
      email: "a@b.co",
      password: "[redacted]",
      nested: { apiKey: "[redacted]", token: "[redacted]", ok: 1 },
    });
  });
});
