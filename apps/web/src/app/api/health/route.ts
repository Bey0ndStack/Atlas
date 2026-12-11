import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/server/db/client";
import { env } from "@/server/env";

export const dynamic = "force-dynamic";

/**
 * Liveness + readiness. Returns no internal details, but says which part is unhealthy so a bad
 * configuration is not mistaken for an unreachable database. The detail goes to the server log.
 */
export async function GET() {
  try {
    env();
  } catch (error) {
    console.error("health: invalid server environment", error instanceof Error ? error.message : error);
    return NextResponse.json({ status: "degraded", reason: "configuration" }, { status: 503 });
  }
  try {
    await db().execute(sql`select 1`);
    return NextResponse.json({ status: "ok", database: "ok" });
  } catch {
    return NextResponse.json(
      { status: "degraded", reason: "database", database: "unreachable" },
      { status: 503 },
    );
  }
}
