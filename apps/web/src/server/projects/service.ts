import { and, count, desc, eq, isNotNull, isNull, like, or } from "drizzle-orm";
import { z } from "zod";
import { slugify } from "@/lib/slug";
import { recordActivity } from "@/server/audit/activity";
import { getPlan, isWithinLimit } from "@/server/billing/plans";
import { recordUsage } from "@/server/billing/usage";
import { db } from "@/server/db/client";
import { activityEvents, projects, users, type Project } from "@/server/db/schema";
import { EntitlementError, ForbiddenError, NotFoundError } from "@/server/errors";
import { requireAccess, type Actor, type TenantContext } from "@/server/tenancy/access";
import { parseOrThrow } from "@/server/validation";

export const projectInputSchema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(80, "Use at most 80 characters"),
  description: z.string().trim().max(2000, "Use at most 2000 characters").default(""),
});

/** Every query below filters by ctx.organizationId — the tenant boundary (docs/SECURITY.md §3). */
const inTenant = (ctx: TenantContext) => eq(projects.organizationId, ctx.organizationId);

async function countActive(ctx: TenantContext) {
  const [row] = await db()
    .select({ n: count() })
    .from(projects)
    .where(and(inTenant(ctx), isNull(projects.archivedAt)));
  return row?.n ?? 0;
}

async function assertCanAddActiveProject(ctx: TenantContext) {
  const active = await countActive(ctx);
  if (!isWithinLimit(ctx.planKey, "activeProjects", active)) {
    const plan = getPlan(ctx.planKey);
    throw new EntitlementError(
      `The ${plan.name} plan allows ${plan.limits.activeProjects} active projects. Archive one to continue.`,
    );
  }
}

async function uniqueSlug(ctx: TenantContext, name: string) {
  const base = slugify(name);
  const taken = await db()
    .select({ slug: projects.slug })
    .from(projects)
    .where(and(inTenant(ctx), or(eq(projects.slug, base), like(projects.slug, `${base}-%`))));
  const set = new Set(taken.map((t) => t.slug));
  if (!set.has(base)) return base;
  for (let i = 2; ; i++) if (!set.has(`${base}-${i}`)) return `${base}-${i}`;
}

export async function listProjects(actor: Actor, orgSlug: string, opts: { archived?: boolean } = {}) {
  const ctx = await requireAccess(actor, orgSlug, "project:read");
  const rows = await db()
    .select()
    .from(projects)
    .where(and(inTenant(ctx), opts.archived ? isNotNull(projects.archivedAt) : isNull(projects.archivedAt)))
    .orderBy(desc(projects.updatedAt));
  return { ctx, projects: rows };
}

export async function getProject(actor: Actor, orgSlug: string, projectSlug: string) {
  const ctx = await requireAccess(actor, orgSlug, "project:read");
  const [project] = await db()
    .select()
    .from(projects)
    .where(and(inTenant(ctx), eq(projects.slug, projectSlug)))
    .limit(1);
  if (!project) throw new NotFoundError("Project");
  return { ctx, project };
}

async function loadById(ctx: TenantContext, projectId: string): Promise<Project> {
  const parsedId = z.uuid().safeParse(projectId);
  if (!parsedId.success) throw new NotFoundError("Project");
  const [project] = await db()
    .select()
    .from(projects)
    .where(and(inTenant(ctx), eq(projects.id, parsedId.data)))
    .limit(1);
  if (!project) throw new NotFoundError("Project");
  return project;
}

export async function createProject(actor: Actor, orgSlug: string, raw: unknown) {
  const ctx = await requireAccess(actor, orgSlug, "project:create");
  if (!actor.emailVerified) throw new ForbiddenError("Verify your email address before creating projects.");
  const input = parseOrThrow(projectInputSchema, raw);
  await assertCanAddActiveProject(ctx);

  const project = await db().transaction(async (tx) => {
    const slug = await uniqueSlug(ctx, input.name);
    const [created] = await tx
      .insert(projects)
      .values({
        organizationId: ctx.organizationId,
        name: input.name,
        slug,
        description: input.description,
        createdById: actor.userId,
      })
      .returning();
    await recordActivity(
      {
        organizationId: ctx.organizationId,
        projectId: created!.id,
        actorUserId: actor.userId,
        action: "project.created",
        metadata: { name: input.name },
      },
      tx,
    );
    return created!;
  });
  await recordUsage(ctx.organizationId, "projects.created", actor.userId);
  return project;
}

export async function updateProject(actor: Actor, orgSlug: string, projectId: string, raw: unknown) {
  const ctx = await requireAccess(actor, orgSlug, "project:update");
  const existing = await loadById(ctx, projectId);
  if (existing.archivedAt) throw new ForbiddenError("Restore this project before editing it.");
  const input = parseOrThrow(projectInputSchema, raw);
  const changed = (["name", "description"] as const).filter((k) => existing[k] !== input[k]);
  if (!changed.length) return existing;
  const [updated] = await db()
    .update(projects)
    .set({ name: input.name, description: input.description })
    .where(and(inTenant(ctx), eq(projects.id, existing.id)))
    .returning();
  await recordActivity({
    organizationId: ctx.organizationId,
    projectId: existing.id,
    actorUserId: actor.userId,
    action: "project.updated",
    metadata: { fields: changed },
  });
  return updated!;
}

export async function archiveProject(actor: Actor, orgSlug: string, projectId: string) {
  const ctx = await requireAccess(actor, orgSlug, "project:archive");
  const existing = await loadById(ctx, projectId);
  if (existing.archivedAt) return existing;
  const [updated] = await db()
    .update(projects)
    .set({ archivedAt: new Date() })
    .where(and(inTenant(ctx), eq(projects.id, existing.id)))
    .returning();
  await recordActivity({
    organizationId: ctx.organizationId,
    projectId: existing.id,
    actorUserId: actor.userId,
    action: "project.archived",
  });
  return updated!;
}

export async function restoreProject(actor: Actor, orgSlug: string, projectId: string) {
  const ctx = await requireAccess(actor, orgSlug, "project:archive");
  const existing = await loadById(ctx, projectId);
  if (!existing.archivedAt) return existing;
  await assertCanAddActiveProject(ctx);
  const [updated] = await db()
    .update(projects)
    .set({ archivedAt: null })
    .where(and(inTenant(ctx), eq(projects.id, existing.id)))
    .returning();
  await recordActivity({
    organizationId: ctx.organizationId,
    projectId: existing.id,
    actorUserId: actor.userId,
    action: "project.restored",
  });
  return updated!;
}

export async function getProjectActivity(ctx: TenantContext, projectId: string, limit = 25) {
  return db()
    .select({
      id: activityEvents.id,
      action: activityEvents.action,
      metadata: activityEvents.metadata,
      createdAt: activityEvents.createdAt,
      actorName: users.name,
    })
    .from(activityEvents)
    .leftJoin(users, eq(users.id, activityEvents.actorUserId))
    .where(
      and(eq(activityEvents.organizationId, ctx.organizationId), eq(activityEvents.projectId, projectId)),
    )
    .orderBy(desc(activityEvents.createdAt))
    .limit(limit);
}

export async function getWorkspaceOverview(actor: Actor, orgSlug: string) {
  const ctx = await requireAccess(actor, orgSlug, "org:read");
  const [active, archived, recentProjects, recentActivity] = await Promise.all([
    countActive(ctx),
    db()
      .select({ n: count() })
      .from(projects)
      .where(and(inTenant(ctx), isNotNull(projects.archivedAt)))
      .then((r) => r[0]?.n ?? 0),
    db()
      .select()
      .from(projects)
      .where(and(inTenant(ctx), isNull(projects.archivedAt)))
      .orderBy(desc(projects.updatedAt))
      .limit(5),
    db()
      .select({
        id: activityEvents.id,
        action: activityEvents.action,
        metadata: activityEvents.metadata,
        createdAt: activityEvents.createdAt,
        actorName: users.name,
        projectName: projects.name,
        projectSlug: projects.slug,
      })
      .from(activityEvents)
      .leftJoin(users, eq(users.id, activityEvents.actorUserId))
      .leftJoin(projects, eq(projects.id, activityEvents.projectId))
      .where(eq(activityEvents.organizationId, ctx.organizationId))
      .orderBy(desc(activityEvents.createdAt))
      .limit(8),
  ]);
  return { ctx, plan: getPlan(ctx.planKey), counts: { active, archived }, recentProjects, recentActivity };
}
