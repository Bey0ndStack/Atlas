import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { findMembershipBySlug, type AtlasDatabase } from "@atlas/db";
import { can, type Action } from "@atlas/domain";
import type { AtlasRequest } from "../common/request";
import { DB } from "../database/database.module";
import { REQUIRED_ACTION } from "../auth/decorators";

/**
 * Tenant gate for routes marked @RequirePermission. Mirrors web's requireAccess(): same membership query,
 * same permission matrix, and non-members get 404 (not 403) so tenants cannot probe for each other.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DB) private readonly db: AtlasDatabase,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const action = this.reflector.getAllAndOverride<Action | undefined>(REQUIRED_ACTION, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!action) return true;
    const req = ctx.switchToHttp().getRequest<AtlasRequest>();
    const org = req.params.org;
    if (!req.user || typeof org !== "string") throw new NotFoundException();
    const membership = await findMembershipBySlug(this.db, req.user.id, org);
    if (!membership) throw new NotFoundException("Workspace not found");
    if (!can(membership.role, action)) throw new ForbiddenException();
    req.tenant = membership;
    return true;
  }
}
