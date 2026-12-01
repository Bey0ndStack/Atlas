import { Global, Inject, Injectable, Module, type OnModuleDestroy } from "@nestjs/common";
import { createDatabase, type AtlasDatabase } from "@atlas/db";
import { API_ENV, type ApiEnv } from "../config/env";

export const DB = Symbol("DB");
export const DB_POOL = Symbol("DB_POOL");

@Injectable()
export class DatabaseLifecycle implements OnModuleDestroy {
  constructor(@Inject(DB_POOL) private readonly pool: { end(): Promise<void> }) {}
  async onModuleDestroy() {
    await this.pool.end();
  }
}

/** One pooled client per API process, on the shared @atlas/db schema (ADR-0012). */
@Global()
@Module({
  providers: [
    {
      provide: "ATLAS_DB_HANDLE",
      inject: [API_ENV],
      useFactory: (env: ApiEnv) => createDatabase(env.DATABASE_URL),
    },
    { provide: DB, inject: ["ATLAS_DB_HANDLE"], useFactory: (h: { db: AtlasDatabase }) => h.db },
    { provide: DB_POOL, inject: ["ATLAS_DB_HANDLE"], useFactory: (h: { pool: unknown }) => h.pool },
    DatabaseLifecycle,
  ],
  exports: [DB],
})
export class DatabaseModule {}
