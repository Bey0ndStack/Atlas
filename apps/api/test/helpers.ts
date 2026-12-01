import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { createDatabase, hashToken, memberships, organizations, projects, sessions, users } from "@atlas/db";
import type { AiPriceTable } from "@atlas/domain";
import { loadAiConfig } from "../src/ai/config";
import { ProviderRegistry } from "../src/ai/registry";
import { AppModule } from "../src/app.module";
import { loadApiEnv } from "../src/config/env";
import { configureApp } from "../src/configure";
import { LocalHashEmbeddings, type EmbeddingProvider } from "../src/knowledge/embeddings";
import { FetchError, type DocumentFetcher } from "../src/knowledge/fetcher";
import { DOCUMENT_FETCHER, EMBEDDINGS } from "../src/knowledge/knowledge.service";
import { AI_PRICING } from "../src/ai/usage.service";
import type { NestExpressApplication } from "@nestjs/platform-express";

export const ORIGIN = "http://atlas.test";

export async function createApp(
  opts: {
    registry?: ProviderRegistry;
    fetcher?: DocumentFetcher;
    embeddings?: EmbeddingProvider | null;
    /** Operator price table (ADR-0019); none by default, so AI calls are recorded as unpriced. */
    pricing?: AiPriceTable | null;
  } = {},
): Promise<{ app: INestApplication; close: () => Promise<void> }> {
  const env = loadApiEnv({ NODE_ENV: "test", DATABASE_URL: process.env.DATABASE_URL_TEST, APP_URL: ORIGIN });
  let builder = Test.createTestingModule({ imports: [AppModule.forRoot(env)] });
  // Tests never use real provider keys: no providers by default, or an explicit fixture registry.
  builder = builder
    .overrideProvider(ProviderRegistry)
    .useValue(opts.registry ?? new ProviderRegistry(loadAiConfig({}), []))
    // Tests never reach the network: documents come from a fixture fetcher unless a test says otherwise.
    .overrideProvider(DOCUMENT_FETCHER)
    .useValue(opts.fetcher ?? fixtureFetcher())
    .overrideProvider(EMBEDDINGS)
    .useValue(opts.embeddings === undefined ? new LocalHashEmbeddings() : opts.embeddings)
    .overrideProvider(AI_PRICING)
    .useValue(opts.pricing ?? null);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  await app.init();
  return { app, close: () => app.close() };
}

export const testDb = () => createDatabase(process.env.DATABASE_URL_TEST!, { max: 2 });

let n = 0;

/**
 * Creates a user, personal org and a session row exactly as the web app does (same schema, same token
 * hashing from @atlas/db), returning the raw cookie token a browser would hold.
 */
export async function seedUserWithSession(
  name = `User ${++n}`,
  opts: { expired?: boolean; suspended?: boolean } = {},
) {
  const { db, pool } = testDb();
  const tag = `${Date.now()}-${++n}`;
  const [user] = await db
    .insert(users)
    .values({
      email: `u${tag}@example.com`,
      name,
      passwordHash: "x",
      status: opts.suspended ? "SUSPENDED" : "ACTIVE",
      emailVerifiedAt: new Date(),
    })
    .returning();
  const [org] = await db
    .insert(organizations)
    .values({ name: `${name}'s workspace`, slug: `org-${tag}` })
    .returning();
  await db.insert(memberships).values({ userId: user!.id, organizationId: org!.id, role: "OWNER" });
  const token = randomBytes(32).toString("base64url");
  await db.insert(sessions).values({
    tokenHash: hashToken(token),
    userId: user!.id,
    expiresAt: new Date(Date.now() + (opts.expired ? -1000 : 3_600_000)),
  });
  const [project] = await db
    .insert(projects)
    .values({ organizationId: org!.id, name: `${name} project`, slug: `p-${tag}`, createdById: user!.id })
    .returning();
  await pool.end();
  return { user: user!, org: org!, project: project!, token, cookie: `atlas_session=${token}` };
}

export async function addMembership(
  userId: string,
  organizationId: string,
  role: "ADMIN" | "MEMBER" | "VIEWER",
) {
  const { db, pool } = testDb();
  await db.insert(memberships).values({ userId, organizationId, role });
  await pool.end();
}

export async function revokeSessions(userId: string) {
  const { db, pool } = testDb();
  const { eq } = await import("drizzle-orm");
  await db.delete(sessions).where(eq(sessions.userId, userId));
  await pool.end();
}

/**
 * Serves the documentation snapshot in test/fixtures/knowledge for the platform-library URLs (fixture data, not a
 * live fetch). Unknown URLs fail like an unreachable host.
 */
export function fixtureFetcher(): DocumentFetcher {
  return async (url) => {
    const tf = /terraform-provider-aws\/[^/]+\/website\/docs\/r\/([a-z0-9_]+)\.html\.markdown$/.exec(url);
    const aws = /raw\.githubusercontent\.com\/awsdocs\/.+\/([^/]+)\.md$/.exec(url);
    const file = tf ? `tf_${tf[1]}.md` : aws ? `aws_${aws[1]}.md` : null;
    if (!file || !existsSync(path.join(FIXTURES, file)))
      throw new FetchError(`Could not reach ${new URL(url).hostname}: blocked in tests`, true);
    return { text: readFileSync(path.join(FIXTURES, file), "utf8"), contentType: "text/markdown" };
  };
}
const FIXTURES = path.join(__dirname, "fixtures/knowledge");
