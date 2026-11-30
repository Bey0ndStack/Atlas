import "reflect-metadata";
import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module";
import { loadApiEnv } from "./config/env";
import { API_PREFIX, configureApp } from "./configure";

export { API_PREFIX };

async function bootstrap() {
  const env = loadApiEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    logger: ["error", "warn", "log"],
  });
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(env.API_PORT);
  Logger.log(`Atlas API listening on :${env.API_PORT}/${API_PREFIX}`, "Bootstrap");
}

void bootstrap();
