import path from "node:path";
import { config } from "dotenv";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "../src/schema";

config({ path: path.resolve(__dirname, "../../../.env") });

/**
 * Local demo data. Idempotent. Every project it creates is flagged isDemo and labeled "Demo data"
 * in the UI. Refuses to run in production.
 */
async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to seed demo data in production");
  const email = (process.env.SEED_DEMO_EMAIL ?? "demo@atlas.local").toLowerCase();
  const password = process.env.SEED_DEMO_PASSWORD;
  if (!password) throw new Error("SEED_DEMO_PASSWORD is required");

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const db = drizzle(pool, { schema });
  const existing = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (existing.length) {
    console.log(`demo user ${email} already exists — nothing to do`);
    await pool.end();
    return;
  }

  await db.transaction(async (tx) => {
    const [user] = await tx
      .insert(schema.users)
      .values({
        email,
        name: "Demo Engineer",
        passwordHash: await bcrypt.hash(password, 12),
        emailVerifiedAt: new Date(),
      })
      .returning();
    const [org] = await tx
      .insert(schema.organizations)
      .values({ name: "Demo workspace", slug: "demo", kind: "PERSONAL" })
      .returning();
    await tx.insert(schema.memberships).values({ userId: user!.id, organizationId: org!.id, role: "OWNER" });
    const demoProjects = [
      {
        name: "Storefront platform",
        slug: "storefront-platform",
        description: "E-commerce web app for ~50,000 users: highly available, cost-conscious, containerized.",
      },
      {
        name: "Internal reporting API",
        slug: "internal-reporting-api",
        description: "Internal-only API that serves finance dashboards from a PostgreSQL warehouse.",
      },
    ];
    for (const p of demoProjects) {
      const [project] = await tx
        .insert(schema.projects)
        .values({ ...p, organizationId: org!.id, createdById: user!.id, isDemo: true })
        .returning();
      await tx.insert(schema.activityEvents).values({
        organizationId: org!.id,
        projectId: project!.id,
        actorUserId: user!.id,
        action: "project.created",
        metadata: { name: p.name, demo: true },
      });
    }
  });
  console.log(`seeded demo user ${email} with workspace /w/demo`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
