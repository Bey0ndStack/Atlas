import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";
import { loadApiEnv } from "./config/env";

export const API_PREFIX = "api/v1";

async function bootstrap() {
  const env = loadApiEnv();
  const app = await NestFactory.create(AppModule.forRoot(env), { logger: ["error", "warn", "log"] });
  app.setGlobalPrefix(API_PREFIX);
  app.getHttpAdapter().getInstance().disable("x-powered-by");
  app.enableShutdownHooks();
  await app.listen(env.API_PORT);
  Logger.log(`Atlas API listening on :${env.API_PORT}/${API_PREFIX}`, "Bootstrap");
}

void bootstrap();
