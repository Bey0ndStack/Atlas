import {
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { findSessionUser, SESSION_COOKIE, type AtlasDatabase } from "@atlas/db";
import { parseCookies } from "../common/cookies";
import type { AtlasRequest } from "../common/request";
import { DB } from "../database/database.module";
import { IS_PUBLIC } from "./decorators";

/**
 * Authenticates the same `atlas_session` cookie the web app issues, using the shared query from @atlas/db
 * (ADR-0012). Expired, revoked (deleted) and suspended sessions are rejected. Sliding renewal stays with the
 * web app, which the browser hits on every navigation.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(DB) private readonly db: AtlasDatabase,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()])) return true;
    const req = ctx.switchToHttp().getRequest<AtlasRequest>();
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token) throw new UnauthorizedException();
    const row = await findSessionUser(this.db, token);
    if (!row || row.status !== "ACTIVE") throw new UnauthorizedException();
    const { lastSeenAt: _l, ...user } = row;
    req.user = user;
    return true;
  }
}
