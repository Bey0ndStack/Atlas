import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/server/env";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { atlasPool?: Pool; atlasDb?: Database };

/** Single pooled connection per process (survives Next.js dev hot reloads). */
export function db(): Database {
  if (!globalForDb.atlasDb) {
    globalForDb.atlasPool = new Pool({ connectionString: env().DATABASE_URL, max: 10 });
    globalForDb.atlasDb = drizzle(globalForDb.atlasPool, { schema });
  }
  return globalForDb.atlasDb;
}

export async function closeDb() {
  await globalForDb.atlasPool?.end();
  globalForDb.atlasPool = undefined;
  globalForDb.atlasDb = undefined;
}
