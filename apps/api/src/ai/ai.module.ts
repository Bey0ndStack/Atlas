import { readFileSync } from "node:fs";
import { Controller, Get, Global, Module } from "@nestjs/common";
import { loadAiConfig } from "./config";
import { FixtureProvider } from "./providers/fixture";
import { ProviderRegistry } from "./registry";
import { AI_PRICING, AiUsageService, pricingFromEnv } from "./usage.service";

export const AI_REGISTRY = Symbol("AI_REGISTRY");

/**
 * Builds the provider registry from env. For deterministic local E2E runs, ATLAS_AI_FIXTURES may point to a
 * JSON array of scripted model responses served by the fixture provider; it is refused in production.
 */
export function registryFromEnv(env: NodeJS.ProcessEnv = process.env): ProviderRegistry {
  const extra = [];
  if (env.ATLAS_AI_FIXTURES) {
    if (env.NODE_ENV === "production") throw new Error("ATLAS_AI_FIXTURES is not allowed in production");
    const responses = JSON.parse(readFileSync(env.ATLAS_AI_FIXTURES, "utf8")) as unknown[];
    extra.push(new FixtureProvider().enqueue(...(responses as object[])));
  }
  return new ProviderRegistry(loadAiConfig(env), extra);
}

@Controller("ai")
export class AiController {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly usage: AiUsageService,
  ) {}

  /** Which AI providers are usable and for which agent roles. Never includes keys (AI-01, AI-03). */
  @Get("providers")
  providers() {
    const status = this.registry.status();
    return {
      enabled: this.registry.config.enabled,
      anyConfigured: this.registry.forRole("analyst").length > 0,
      providers: status,
      // Whether an operator price table is loaded (ADR-0019); without it calls are metered but unpriced.
      pricing: this.usage.pricingStatus(),
    };
  }
}

@Global()
@Module({
  controllers: [AiController],
  providers: [
    { provide: ProviderRegistry, useFactory: () => registryFromEnv() },
    { provide: AI_PRICING, useFactory: () => pricingFromEnv() },
    AiUsageService,
  ],
  exports: [ProviderRegistry, AiUsageService],
})
export class AiModule {}
