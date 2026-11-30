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
      ctx.addIssue({
        code: "custom",
        path: ["MAIL_TRANSPORT"],
        message: "smtp transport is not implemented yet",
      });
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
