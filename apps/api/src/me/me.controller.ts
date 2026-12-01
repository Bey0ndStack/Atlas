import { Controller, Get, Inject } from "@nestjs/common";
import { asc, eq } from "drizzle-orm";
import { memberships, organizations, type AtlasDatabase } from "@atlas/db";
import { CurrentUser } from "../auth/decorators";
import type { ApiUser } from "../common/request";
import { DB } from "../database/database.module";

@Controller("me")
export class MeController {
  constructor(@Inject(DB) private readonly db: AtlasDatabase) {}

  /** The signed-in user and the workspaces they belong to. */
  @Get()
  async me(@CurrentUser() user: ApiUser) {
    const orgs = await this.db
      .select({
        slug: organizations.slug,
        name: organizations.name,
        kind: organizations.kind,
        role: memberships.role,
      })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(eq(memberships.userId, user.id))
      .orderBy(asc(memberships.createdAt));
    return {
      user: { id: user.id, email: user.email, name: user.name, emailVerified: Boolean(user.emailVerifiedAt) },
      organizations: orgs,
    };
  }
}
