import "dotenv/config";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach } from "vitest";

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is required for integration tests (see .env.example)");
if (!/test/.test(new URL(url).pathname))
  throw new Error("Refusing to run: DATABASE_URL_TEST must point at a *test* database");
process.env.DATABASE_URL = url;
process.env.AUTH_SECRET ??= "integration-test-secret-integration-test-secret";
process.env.MAIL_TRANSPORT = "outbox";
process.env.APP_URL = "http://atlas.test";

const { resetEnvCache } = await import("@/server/env");
const { closeDb, db } = await import("@/server/db/client");
const { resetRateLimits } = await import("@/server/rate-limit");

beforeAll(async () => {
  resetEnvCache();
  const pool = new Pool({ connectionString: url, max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: "./drizzle" });
  await pool.end();
});

beforeEach(async () => {
  resetRateLimits();
  await db().execute(sql`TRUNCATE users, organizations, dev_mail_messages RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await closeDb();
});
