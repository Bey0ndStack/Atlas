import type { NestExpressApplication } from "@nestjs/platform-express";

export const API_PREFIX = "api/v1";

/** Shared HTTP setup for the server and the test app, so tests exercise the same limits. */
export function configureApp(app: NestExpressApplication) {
  app.setGlobalPrefix(API_PREFIX);
  // draw.io imports carry diagram XML; everything else is small. Zod bodies enforce per-route limits.
  app.useBodyParser("json", { limit: "2mb" });
  app.getHttpAdapter().getInstance().disable("x-powered-by");
}
