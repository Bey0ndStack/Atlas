import path from "node:path";
import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import { beforeAll } from "vitest";
import { MIGRATIONS_DIR } from "@atlas/db";

config({ path: path.resolve(__dirname, "../../../.env") });

const url = process.env.DATABASE_URL_TEST;
if (!url) throw new Error("DATABASE_URL_TEST is required for API integration tests (see .env.example)");
if (!/test/.test(new URL(url).pathname))
  throw new Error("Refusing to run: DATABASE_URL_TEST must point at a *test* database");

beforeAll(async () => {
  const pool = new Pool({ connectionString: url, max: 1 });
  await migrate(drizzle(pool), { migrationsFolder: MIGRATIONS_DIR });
  await drizzle(pool).execute(
    sql`TRUNCATE users, organizations, dev_mail_messages, knowledge_sources RESTART IDENTITY CASCADE`,
  );
  await pool.end();
});
