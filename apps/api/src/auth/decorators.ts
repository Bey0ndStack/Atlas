import { createParamDecorator, SetMetadata, type ExecutionContext } from "@nestjs/common";
import type { Action } from "@atlas/domain";
import type { AtlasRequest } from "../common/request";

export const IS_PUBLIC = "atlas:isPublic";
/** Opt a route out of authentication. Everything else requires a valid session (secure by default). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export const REQUIRED_ACTION = "atlas:requiredAction";
/** Tenant-scoped route: requires membership in `:org` with a role allowed to perform `action`. */
export const RequirePermission = (action: Action) => SetMetadata(REQUIRED_ACTION, action);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AtlasRequest>().user;
});

export const CurrentTenant = createParamDecorator((_: unknown, ctx: ExecutionContext) => {
  return ctx.switchToHttp().getRequest<AtlasRequest>().tenant;
});
