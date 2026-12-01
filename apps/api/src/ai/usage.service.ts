import { readFileSync } from "node:fs";
import { HttpException, HttpStatus, Inject, Injectable, Optional } from "@nestjs/common";
import { and, eq, gte, sql } from "drizzle-orm";
import { usageEvents, type AtlasDatabase } from "@atlas/db";
import {
  aiPriceTableSchema,
  costMicroUsd,
  getPlan,
  limitFor,
  priceFor,
  type AiPriceTable,
} from "@atlas/domain";
import { DB } from "../database/database.module";
import type { ProviderId } from "./types";

export const AI_CALLS = "ai.calls";
/** Total cost of priced AI calls (chat and embeddings), in micro-dollars (1 USD = 1,000,000). */
export const AI_COST = "ai.cost.microusd";
export const AI_PRICING = Symbol("AI_PRICING");

/**
 * Operator-supplied price table (ADR-0019): ATLAS_AI_PRICING_FILE points to a JSON file in the aiPriceTableSchema
 * format. Unset means no prices: calls are recorded as unpriced. An invalid file stops startup instead of
 * silently producing wrong costs.
 */
export function pricingFromEnv(env: NodeJS.ProcessEnv = process.env): AiPriceTable | null {
  if (!env.ATLAS_AI_PRICING_FILE) return null;
  const parsed = aiPriceTableSchema.safeParse(JSON.parse(readFileSync(env.ATLAS_AI_PRICING_FILE, "utf8")));
  if (!parsed.success)
    throw new Error(
      `ATLAS_AI_PRICING_FILE is invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`,
    );
  return parsed.data;
}
/** Characters sent to a hosted embedding provider (the unit the monthly allowance is checked against). */
export const EMBEDDING_CHARACTERS = "embeddings.characters";

/** Thrown before a hosted embedding call that would exceed the organization's monthly allowance. */
export class EmbeddingAllowanceError extends HttpException {
  readonly retryable = false;
  constructor(message: string) {
    super({ code: "entitlement", message }, HttpStatus.PAYMENT_REQUIRED);
  }
}

/** AI metering and limits (AI-04, BILL-02). Limits are checked before a model is called. */
@Injectable()
export class AiUsageService {
  constructor(
    @Inject(DB) private readonly db: AtlasDatabase,
    @Optional() @Inject(AI_PRICING) private readonly pricing: AiPriceTable | null = null,
  ) {}

  /** Whether costs can be computed, without exposing prices to callers that only need the status. */
  pricingStatus() {
    return { configured: this.pricing !== null, currency: "USD", entries: this.pricing?.prices.length ?? 0 };
  }

  /** Cost rows for one call: the cost when a price is in effect, otherwise an unpriced marker (never a guess). */
  private costRows(
    organizationId: string,
    userId: string | null,
    kind: "chat" | "embedding",
    provider: string,
    model: string,
    usage: { inputTokens: number | null; outputTokens?: number },
  ): (typeof usageEvents.$inferInsert)[] {
    const price =
      usage.inputTokens === null ? null : priceFor(this.pricing, kind, provider, model, new Date());
    if (!price || usage.inputTokens === null)
      return [{ organizationId, userId, metric: `ai.unpriced.${kind}.${provider}`, quantity: 1 }];
    const micro = costMicroUsd(price, { inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });
    return [
      { organizationId, userId, metric: AI_COST, quantity: micro },
      { organizationId, userId, metric: `${AI_COST}.${provider}`, quantity: micro },
    ];
  }

  private monthStart(now = new Date()) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  }

  async callsThisMonth(organizationId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`coalesce(sum(${usageEvents.quantity}), 0)::int` })
      .from(usageEvents)
      .where(
        and(
          eq(usageEvents.organizationId, organizationId),
          eq(usageEvents.metric, AI_CALLS),
          gte(usageEvents.createdAt, this.monthStart()),
        ),
      );
    return row?.n ?? 0;
  }

  /** Throws 402 with an upgrade-oriented message when the plan's monthly AI allowance is used up (BILL-04). */
  async assertWithinLimit(organizationId: string, planKey: string, plannedCalls = 1) {
    const limit = limitFor(planKey, "aiMessagesPerMonth");
    if (limit === null) return;
    const used = await this.callsThisMonth(organizationId);
    if (used + plannedCalls > limit) {
      throw new HttpException(
        {
          code: "entitlement",
          message: `The ${getPlan(planKey).name} plan includes ${limit} AI requests per month and this workspace has used ${used}. Upgrade or wait for next month.`,
        },
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
  }

  async record(
    organizationId: string,
    userId: string,
    provider: ProviderId,
    model: string,
    usage: { inputTokens: number; outputTokens: number },
  ) {
    await this.db
      .insert(usageEvents)
      .values([
        { organizationId, userId, metric: AI_CALLS, quantity: 1 },
        { organizationId, userId, metric: `ai.tokens.input.${provider}`, quantity: usage.inputTokens },
        { organizationId, userId, metric: `ai.tokens.output.${provider}`, quantity: usage.outputTokens },
        ...this.costRows(organizationId, userId, "chat", provider, model, usage),
      ]);
  }

  // ── hosted embeddings (#116) ───────────────────────────────────────────────
  async embeddingCharactersThisMonth(organizationId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<string>`coalesce(sum(${usageEvents.quantity}), 0)::bigint` })
      .from(usageEvents)
      .where(
        and(
          eq(usageEvents.organizationId, organizationId),
          eq(usageEvents.metric, EMBEDDING_CHARACTERS),
          gte(usageEvents.createdAt, this.monthStart()),
        ),
      );
    return Number(row?.n ?? 0);
  }

  /** Refuses (402) before the provider is called when the planned characters would exceed the monthly allowance. */
  async assertEmbeddingAllowance(organizationId: string, planKey: string, plannedCharacters: number) {
    const limit = limitFor(planKey, "embeddingCharactersPerMonth");
    if (limit === null) return;
    const used = await this.embeddingCharactersThisMonth(organizationId);
    if (used + plannedCharacters > limit)
      throw new EmbeddingAllowanceError(
        `The ${getPlan(planKey).name} plan includes ${limit.toLocaleString("en-US")} characters of hosted embeddings per month; this workspace has used ${used.toLocaleString("en-US")} and this request needs ${plannedCharacters.toLocaleString("en-US")}. Upgrade or wait for next month.`,
      );
  }

  async recordEmbedding(
    organizationId: string,
    userId: string | null,
    provider: string,
    model: string,
    usage: { characters: number; inputTokens: number | null },
  ) {
    const rows: (typeof usageEvents.$inferInsert)[] = [
      { organizationId, userId, metric: EMBEDDING_CHARACTERS, quantity: usage.characters },
      { organizationId, userId, metric: `embeddings.calls.${provider}`, quantity: 1 },
    ];
    if (usage.inputTokens !== null)
      rows.push({
        organizationId,
        userId,
        metric: `embeddings.tokens.${provider}`,
        quantity: usage.inputTokens,
      });
    // Embedding cost needs provider-reported tokens; without them (Gemini batch) the call is unpriced.
    rows.push(...this.costRows(organizationId, userId, "embedding", provider, model, usage));
    await this.db.insert(usageEvents).values(rows);
  }
}
