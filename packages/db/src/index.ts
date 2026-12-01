import path from "node:path";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool, type PoolConfig } from "pg";
import * as schema from "./schema";

export * from "./schema";
export { schema };

export type AtlasDatabase = NodePgDatabase<typeof schema>;

/** Absolute path to the committed SQL migrations (shared by web, API, tests and the migrate script). */
export const MIGRATIONS_DIR = path.resolve(__dirname, "../drizzle");

/** Creates a pooled Drizzle client. Each app owns its pool; the schema and queries are shared. */
export function createDatabase(connectionString: string, options: Omit<PoolConfig, "connectionString"> = {}) {
  const pool = new Pool({ connectionString, max: 10, ...options });
  return { pool, db: drizzle(pool, { schema }) as AtlasDatabase };
}
export * from "./identity";
