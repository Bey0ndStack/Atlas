import {
  ForbiddenException,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { API_ENV, type ApiEnv } from "../config/env";
import type { AtlasRequest } from "../common/request";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF defence for cookie-authenticated requests: state-changing methods must come from an allowed Origin.
 * Browsers always send Origin on cross-site and same-site POST/PUT/PATCH/DELETE.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(@Inject(API_ENV) private readonly env: ApiEnv) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<AtlasRequest>();
    if (SAFE.has(req.method)) return true;
    const origin = (req.headers.origin ?? "").replace(/\/$/, "");
    if (origin && this.env.allowedOrigins.includes(origin)) return true;
    throw new ForbiddenException("Cross-site request blocked");
  }
}
