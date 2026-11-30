import { Controller, Get, HttpCode, Inject, ServiceUnavailableException } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { AtlasDatabase } from "@atlas/db";
import { Public } from "../auth/decorators";
import { DB } from "../database/database.module";

@Controller("health")
export class HealthController {
  constructor(@Inject(DB) private readonly db: AtlasDatabase) {}

  /** Liveness + database readiness. Returns no internal details. */
  @Public()
  @Get()
  @HttpCode(200)
  async health() {
    try {
      await this.db.execute(sql`select 1`);
      return { status: "ok", service: "api", database: "ok" };
    } catch {
      throw new ServiceUnavailableException({ status: "degraded", service: "api", database: "unreachable" });
    }
  }
}
