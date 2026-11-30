import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { activityEvents, usageEvents } from "@/server/db/schema";
import { EntitlementError, ForbiddenError, NotFoundError } from "@/server/errors";
import {
  archiveProject,
  createProject,
  getProject,
  getWorkspaceOverview,
  listProjects,
  restoreProject,
  updateProject,
} from "@/server/projects/service";
import { addMember, newVerifiedUser } from "./helpers";

describe("multi-tenant isolation", () => {
  it("users cannot read or modify another organization's projects by slug or by id", async () => {
    const alice = await newVerifiedUser("Alice");
    const mallory = await newVerifiedUser("Mallory");
    const secret = await createProject(alice.actor, alice.organizationSlug, { name: "Payments API" });

    // Using the victim's org slug: not a member -> NotFound (no existence oracle).
    await expect(listProjects(mallory.actor, alice.organizationSlug)).rejects.toBeInstanceOf(NotFoundError);
    await expect(getProject(mallory.actor, alice.organizationSlug, secret.slug)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(getWorkspaceOverview(mallory.actor, alice.organizationSlug)).rejects.toBeInstanceOf(
      NotFoundError,
    );

    // Using their own org with the victim's project id or slug: still not found.
    await expect(getProject(mallory.actor, mallory.organizationSlug, secret.slug)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      updateProject(mallory.actor, mallory.organizationSlug, secret.id, { name: "pwned" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(archiveProject(mallory.actor, mallory.organizationSlug, secret.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(restoreProject(mallory.actor, mallory.organizationSlug, secret.id)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      updateProject(mallory.actor, mallory.organizationSlug, "not-a-uuid", { name: "x" }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const { project } = await getProject(alice.actor, alice.organizationSlug, secret.slug);
    expect(project.name).toBe("Payments API");
    expect(project.archivedAt).toBeNull();
    expect((await listProjects(mallory.actor, mallory.organizationSlug)).projects).toEqual([]);
  });

  it("enforces roles inside an organization", async () => {
    const owner = await newVerifiedUser("Owner");
    const viewer = await newVerifiedUser("Viewer");
    const member = await newVerifiedUser("Member");
    await addMember(owner.organizationSlug, viewer.userId, "VIEWER");
    await addMember(owner.organizationSlug, member.userId, "MEMBER");
    const p = await createProject(owner.actor, owner.organizationSlug, { name: "Shared" });

    await expect(getProject(viewer.actor, owner.organizationSlug, p.slug)).resolves.toBeTruthy();
    await expect(
      createProject(viewer.actor, owner.organizationSlug, { name: "Nope" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      updateProject(viewer.actor, owner.organizationSlug, p.id, { name: "Nope" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      updateProject(member.actor, owner.organizationSlug, p.id, { name: "Shared v2" }),
    ).resolves.toMatchObject({ name: "Shared v2" });
    await expect(archiveProject(member.actor, owner.organizationSlug, p.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});

describe("projects", () => {
  it("requires a verified email to create projects", async () => {
    const u = await newVerifiedUser();
    await expect(
      createProject({ ...u.actor, emailVerified: false }, u.organizationSlug, { name: "X project" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("generates unique slugs per organization", async () => {
    const a = await newVerifiedUser();
    const b = await newVerifiedUser();
    const s1 = await createProject(a.actor, a.organizationSlug, { name: "Storefront" });
    const s2 = await createProject(a.actor, a.organizationSlug, { name: "Storefront" });
    const s3 = await createProject(b.actor, b.organizationSlug, { name: "Storefront" });
    expect([s1.slug, s2.slug, s3.slug]).toEqual(["storefront", "storefront-2", "storefront"]);
  });

  it("enforces the plan's active project limit; archiving frees a slot, restoring re-checks", async () => {
    const u = await newVerifiedUser();
    const created = [];
    for (const name of ["One", "Two", "Three"])
      created.push(await createProject(u.actor, u.organizationSlug, { name }));
    await expect(createProject(u.actor, u.organizationSlug, { name: "Four" })).rejects.toBeInstanceOf(
      EntitlementError,
    );

    await archiveProject(u.actor, u.organizationSlug, created[0]!.id);
    await createProject(u.actor, u.organizationSlug, { name: "Four" });
    await expect(restoreProject(u.actor, u.organizationSlug, created[0]!.id)).rejects.toBeInstanceOf(
      EntitlementError,
    );
    expect(
      (await listProjects(u.actor, u.organizationSlug, { archived: true })).projects.map((p) => p.name),
    ).toEqual(["One"]);
  });

  it("archived projects are read-only", async () => {
    const u = await newVerifiedUser();
    const p = await createProject(u.actor, u.organizationSlug, { name: "Old" });
    await archiveProject(u.actor, u.organizationSlug, p.id);
    await expect(updateProject(u.actor, u.organizationSlug, p.id, { name: "New" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it("records project history and usage", async () => {
    const u = await newVerifiedUser();
    const p = await createProject(u.actor, u.organizationSlug, { name: "History", description: "" });
    await updateProject(u.actor, u.organizationSlug, p.id, {
      name: "History",
      description: "Now with words",
    });
    await updateProject(u.actor, u.organizationSlug, p.id, {
      name: "History",
      description: "Now with words",
    }); // no-op
    await archiveProject(u.actor, u.organizationSlug, p.id);

    const events = await db()
      .select()
      .from(activityEvents)
      .where(eq(activityEvents.projectId, p.id))
      .orderBy(activityEvents.createdAt);
    expect(events.map((e) => e.action)).toEqual(["project.created", "project.updated", "project.archived"]);
    expect(events[1]!.metadata).toEqual({ fields: ["description"] });
    const usage = await db().select().from(usageEvents).where(eq(usageEvents.metric, "projects.created"));
    expect(usage).toHaveLength(1);
  });
});
