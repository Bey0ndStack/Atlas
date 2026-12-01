import { Controller, Get, Inject, NotFoundException, Param } from "@nestjs/common";
import { and, desc, eq, isNull } from "drizzle-orm";
import { projects, type AtlasDatabase } from "@atlas/db";
import { CurrentTenant, RequirePermission } from "../auth/decorators";
import type { ApiTenant } from "../common/request";
import { DB } from "../database/database.module";

const view = {
  id: projects.id,
  slug: projects.slug,
  name: projects.name,
  description: projects.description,
  cloudProvider: projects.cloudProvider,
  stage: projects.stage,
  isDemo: projects.isDemo,
  archivedAt: projects.archivedAt,
  updatedAt: projects.updatedAt,
};

/** Read-only project access for API clients. Writes stay in the web app until migrated (MIGRATION.md). */
@Controller("orgs/:org/projects")
export class ProjectsController {
  constructor(@Inject(DB) private readonly db: AtlasDatabase) {}

  @Get()
  @RequirePermission("project:read")
  async list(@CurrentTenant() tenant: ApiTenant) {
    const rows = await this.db
      .select(view)
      .from(projects)
      .where(and(eq(projects.organizationId, tenant.organizationId), isNull(projects.archivedAt)))
      .orderBy(desc(projects.updatedAt));
    return { projects: rows };
  }

  @Get(":project")
  @RequirePermission("project:read")
  async get(@CurrentTenant() tenant: ApiTenant, @Param("project") slug: string) {
    const [row] = await this.db
      .select(view)
      .from(projects)
      .where(and(eq(projects.organizationId, tenant.organizationId), eq(projects.slug, slug)))
      .limit(1);
    if (!row) throw new NotFoundException("Project not found");
    return { project: row };
  }
}
