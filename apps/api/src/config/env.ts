import { z } from "zod";

/** Validated API environment. Fails fast at startup with a readable message. */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  APP_URL: z.string().url().default("http://localhost:3000"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  /** Comma-separated origins allowed to make state-changing requests. Defaults to APP_URL. */
  API_ALLOWED_ORIGINS: z.string().optional(),
});

export type ApiEnv = z.infer<typeof schema> & { allowedOrigins: string[] };

export function loadApiEnv(source: NodeJS.ProcessEnv = process.env): ApiEnv {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid API environment:\n${issues}`);
  }
  const allowedOrigins = (parsed.data.API_ALLOWED_ORIGINS ?? parsed.data.APP_URL)
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  return { ...parsed.data, allowedOrigins };
}

export const API_ENV = Symbol("API_ENV");
