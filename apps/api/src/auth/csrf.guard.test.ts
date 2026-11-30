import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import { describe, expect, it } from "vitest";
import { loadApiEnv } from "../config/env";
import { CsrfGuard } from "./csrf.guard";

const guard = new CsrfGuard(
  loadApiEnv({ DATABASE_URL: "postgres://x@localhost/db", APP_URL: "https://atlas.example" }),
);
const ctx = (method: string, origin?: string) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ method, headers: origin ? { origin } : {} }) }),
  }) as unknown as ExecutionContext;

describe("CsrfGuard", () => {
  it("allows safe methods from anywhere", () => {
    for (const m of ["GET", "HEAD", "OPTIONS"])
      expect(guard.canActivate(ctx(m, "https://evil.example"))).toBe(true);
  });
  it("allows unsafe methods from an allowed origin (trailing slash tolerated)", () => {
    expect(guard.canActivate(ctx("POST", "https://atlas.example"))).toBe(true);
    expect(guard.canActivate(ctx("DELETE", "https://atlas.example/"))).toBe(true);
  });
  it("blocks unsafe methods from foreign or missing origins", () => {
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(() => guard.canActivate(ctx(m, "https://evil.example"))).toThrow(ForbiddenException);
      expect(() => guard.canActivate(ctx(m))).toThrow(ForbiddenException);
    }
  });
});
