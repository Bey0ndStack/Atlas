import type { INestApplication } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activityEvents, architectureVersions } from "@atlas/db";
import { exampleArchitecture } from "@atlas/domain";
import { addMembership, createApp, ORIGIN, seedUserWithSession, testDb } from "./helpers";

let app: INestApplication;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ app, close } = await createApp());
});
afterAll(async () => {
  await close();
});

type Seed = Awaited<ReturnType<typeof seedUserWithSession>>;
const root = (s: Seed) => `/api/v1/orgs/${s.org.slug}/projects/${s.project.slug}`;
const tf = (s: Seed, v: number) => `${root(s)}/architecture/versions/${v}/terraform`;
const http = () => request(app.getHttpServer());
const post = (url: string, cookie: string) =>
  http().post(url).set("Cookie", cookie).set("Origin", ORIGIN).send({});
const get = (url: string, cookie: string) => http().get(url).set("Cookie", cookie);

/** The kinds the generator has templates for today (network layer); the full example also holds unsupported kinds. */
const NETWORK = new Set([
  "aws.vpc",
  "aws.internet_gateway",
  "aws.subnet",
  "aws.nat_gateway",
  "aws.route_table",
]);
function networkIr() {
  const ir = exampleArchitecture();
  const resources = (ir.resources ?? []).filter((r) => NETWORK.has(r.kind));
  const ids = new Set(resources.map((r) => r.id));
  return {
    ...ir,
    resources,
    relationships: (ir.relationships ?? []).filter((r) => ids.has(r.from) && ids.has(r.to)),
  };
}

async function seedVersion(
  s: Seed,
  version: number,
  status: "approved" | "draft",
  ir: Record<string, unknown> = networkIr() as Record<string, unknown>,
) {
  const { db, pool } = testDb();
  await db.insert(architectureVersions).values({
    organizationId: s.org.id,
    projectId: s.project.id,
    version,
    label: `Fixture v${version}`,
    status,
    source: "user_edit",
    requirementsRevision: 0,
    ir,
    createdById: s.user.id,
  });
  await pool.end();
}

async function events(s: Seed, action: string) {
  const { db, pool } = testDb();
  const rows = await db
    .select()
    .from(activityEvents)
    .where(and(eq(activityEvents.projectId, s.project.id), eq(activityEvents.action, action)));
  await pool.end();
  return rows;
}

describe("Terraform generation API (TF-01, TF-02)", () => {
  it("generates from the approved version, lists files, downloads a byte-stable ZIP and audits each step", async () => {
    const s = await seedUserWithSession("TfOk");
    await seedVersion(s, 1, "approved");

    const gen = await post(tf(s, 1), s.cookie).expect(201);
    expect(gen.body.terraformValidated).toBe(false);
    expect(gen.body.validationNotice).toBe("Not validated by terraform validate yet");
    const paths = gen.body.files.map((f: { path: string }) => f.path);
    expect(paths).toEqual([...paths].sort());
    expect(paths).toContain("main.tf");
    expect(gen.body.files[0].sha256).toMatch(/^[0-9a-f]{64}$/);

    const list = await get(tf(s, 1), s.cookie).expect(200);
    expect(list.body.bundleSha256).toBe(gen.body.bundleSha256);
    expect(list.body.files).toEqual(gen.body.files);

    const zip1 = await get(`${tf(s, 1)}/archive.zip`, s.cookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(zip1.headers["content-type"]).toContain("application/zip");
    expect(zip1.headers["content-disposition"]).toContain(`${s.project.slug}-terraform-v1.zip`);
    const zip2 = await get(`${tf(s, 1)}/archive.zip`, s.cookie)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect((zip1.body as Buffer).equals(zip2.body as Buffer)).toBe(true);
    expect((zip1.body as Buffer).subarray(0, 4).toString("hex")).toBe("504b0304");

    const generated = await events(s, "architecture.terraform_generated");
    expect(generated).toHaveLength(1);
    expect(generated[0]!.metadata).toMatchObject({
      version: 1,
      bundleSha256: gen.body.bundleSha256,
      terraformValidated: false,
    });
    expect(await events(s, "architecture.terraform_downloaded")).toHaveLength(2);
  });

  it("refuses a version that is not approved with 409 and the not_approved blocker", async () => {
    const s = await seedUserWithSession("TfDraft");
    await seedVersion(s, 1, "draft");
    const r = await post(tf(s, 1), s.cookie).expect(409);
    expect(r.body.code).toBe("terraform_refused");
    expect(r.body.blockers.map((b: { code: string }) => b.code)).toContain("not_approved");
    await get(tf(s, 1), s.cookie).expect(409);
    await get(`${tf(s, 1)}/archive.zip`, s.cookie).expect(409);
    expect(await events(s, "architecture.terraform_refused")).toHaveLength(1);
    expect(await events(s, "architecture.terraform_generated")).toHaveLength(0);
  });

  it("refuses an approved version the generator cannot express with 422 and the blockers", async () => {
    const s = await seedUserWithSession("TfUnsupported");
    await seedVersion(s, 1, "approved", exampleArchitecture() as Record<string, unknown>);
    const r = await post(tf(s, 1), s.cookie).expect(422);
    expect(r.body.code).toBe("terraform_refused");
    const codes = r.body.blockers.map((b: { code: string }) => b.code);
    expect(
      codes.some((c: string) =>
        ["unsupported_kinds", "unsupported_relationships", "blocking_findings"].includes(c),
      ),
    ).toBe(true);
    await get(`${tf(s, 1)}/archive.zip`, s.cookie).expect(422);
  });

  it("returns 404 for an unknown version; other tenants get 404; viewers read but cannot generate", async () => {
    const owner = await seedUserWithSession("TfOwner");
    const stranger = await seedUserWithSession("TfStranger");
    const viewer = await seedUserWithSession("TfViewer");
    await addMembership(viewer.user.id, owner.org.id, "VIEWER");
    await seedVersion(owner, 1, "approved");

    await get(tf(owner, 9), owner.cookie).expect(404);
    await get(tf(owner, 1), stranger.cookie).expect(404);
    await post(tf(owner, 1), stranger.cookie).expect(404);
    await get(tf(owner, 1), viewer.cookie).expect(200);
    await post(tf(owner, 1), viewer.cookie).expect(403);
    await get(tf(owner, 1), "").expect(401);
    await http()
      .post(tf(owner, 1))
      .set("Cookie", owner.cookie)
      .set("Origin", "http://evil.test")
      .send({})
      .expect(403);
  });
});
