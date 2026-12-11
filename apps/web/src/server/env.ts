import { z } from "zod";

/**
 * Validated server environment. Imported only from server code; never exposed to the client.
 * Fails fast with a readable message instead of a confusing runtime error later.
 */
const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z.string().url(),
    APP_URL: z.string().url().default("http://localhost:3000"),
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
    MAIL_TRANSPORT: z.enum(["outbox", "smtp"]).default("outbox"),
    // SMTP transport (MAIL_TRANSPORT=smtp). Works with any provider (Amazon SES, Resend, Brevo, ...).
    SMTP_HOST: z.string().optional().default(""),
    SMTP_PORT: z.preprocess(
      (v) => (v === "" ? undefined : v),
      z.coerce.number().int().min(1).max(65535).default(587),
    ),
    // "true" = implicit TLS (usually port 465). Unset: implicit TLS only on 465, otherwise STARTTLS is required.
    SMTP_SECURE: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["true", "false"]).optional()),
    SMTP_USER: z.string().optional().default(""),
    SMTP_PASSWORD: z.string().optional().default(""),
    MAIL_FROM: z.string().optional().default(""),
    AI_PROVIDER: z.string().optional().default(""),
    AI_API_KEY: z.string().optional().default(""),
    AI_MODEL: z.string().optional().default(""),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production" && env.MAIL_TRANSPORT === "outbox") {
      ctx.addIssue({
        code: "custom",
        path: ["MAIL_TRANSPORT"],
        message: "outbox mail transport is dev-only",
      });
    }
    if (env.MAIL_TRANSPORT === "smtp") {
      if (!env.SMTP_HOST) {
        ctx.addIssue({
          code: "custom",
          path: ["SMTP_HOST"],
          message: "SMTP_HOST is required when MAIL_TRANSPORT=smtp",
        });
      }
      if (!env.MAIL_FROM) {
        ctx.addIssue({
          code: "custom",
          path: ["MAIL_FROM"],
          message: "MAIL_FROM is required when MAIL_TRANSPORT=smtp",
        });
      }
      if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) {
        ctx.addIssue({
          code: "custom",
          path: ["SMTP_USER"],
          message: "SMTP_USER and SMTP_PASSWORD must be set together",
        });
      }
    }
  });

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | undefined;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid server environment:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** For tests only. */
export function resetEnvCache() {
  cached = undefined;
}
