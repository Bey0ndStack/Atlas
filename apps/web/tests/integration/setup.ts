import path from "node:path";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { MIGRATIONS_DIR } from "@atlas/db";

config({ path: path.resolve(__dirname, "../../../../.env") });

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
  await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_DIR });
  await pool.end();
});

beforeEach(async () => {
  resetRateLimits();
  await db().execute(sql`TRUNCATE users, organizations, dev_mail_messages RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await closeDb();
});
