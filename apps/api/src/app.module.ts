import { Module, type DynamicModule } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AiModule } from "./ai/ai.module";
import { ArchitectureController } from "./architecture/architecture.controller";
import { ArchitectureService } from "./architecture/architecture.service";
import { TerraformController } from "./architecture/terraform.controller";
import { TerraformService } from "./architecture/terraform.service";
import { CsrfGuard } from "./auth/csrf.guard";
import { SessionGuard } from "./auth/session.guard";
import { API_ENV, loadApiEnv, type ApiEnv } from "./config/env";
import { DatabaseModule } from "./database/database.module";
import { HealthController } from "./health/health.controller";
import { MeController } from "./me/me.controller";
import { ProjectsController } from "./projects/projects.controller";
import { RequirementsController } from "./requirements/requirements.controller";
import { RequirementsService } from "./requirements/requirements.service";
import { TenantGuard } from "./tenancy/tenant.guard";
import { embeddingsFromEnv } from "./knowledge/embeddings";
import { httpFetcher } from "./knowledge/fetcher";
import { KnowledgeController } from "./knowledge/knowledge.controller";
import {
  DOCUMENT_FETCHER,
  EMBEDDINGS,
  EMBEDDINGS_STATUS,
  KnowledgeService,
} from "./knowledge/knowledge.service";
import { KnowledgeWorker } from "./knowledge/knowledge.worker";
import { RulesController } from "./rules/rules.controller";
import { RulesService } from "./rules/rules.service";

/**
 * Root module. Guard order is the security model: CSRF origin check → session → tenant/permission.
 * `forRoot(env)` lets tests inject an environment; production reads process.env.
 */
@Module({})
export class AppModule {
  static forRoot(env: ApiEnv = loadApiEnv()): DynamicModule {
    return {
      module: AppModule,
      global: true,
      imports: [DatabaseModule, AiModule],
      controllers: [
        HealthController,
        MeController,
        ProjectsController,
        RequirementsController,
        ArchitectureController,
        TerraformController,
        RulesController,
        KnowledgeController,
      ],
      providers: [
        RequirementsService,
        ArchitectureService,
        TerraformService,
        RulesService,
        KnowledgeService,
        KnowledgeWorker,
        { provide: EMBEDDINGS, useFactory: () => embeddingsFromEnv().provider },
        { provide: EMBEDDINGS_STATUS, useFactory: () => embeddingsFromEnv().status },
        { provide: DOCUMENT_FETCHER, useFactory: () => httpFetcher() },
        { provide: API_ENV, useValue: env },
        { provide: APP_GUARD, useClass: CsrfGuard },
        { provide: APP_GUARD, useClass: SessionGuard },
        { provide: APP_GUARD, useClass: TenantGuard },
      ],
      exports: [API_ENV],
    };
  }
}
