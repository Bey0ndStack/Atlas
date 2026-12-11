import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { and, eq, gte, sql } from "drizzle-orm";
import { usageEvents, type AtlasDatabase } from "@atlas/db";
import { getPlan, limitFor } from "@atlas/domain";
import { DB } from "../database/database.module";
import { costMicroUsd, lookupPrice, parsePriceTable } from "./pricing";
import type { ProviderId } from "./types";

export const AI_CALLS = "ai.calls";
export const AI_COST_UNPRICED = "ai.cost.unpriced";

/** AI metering and limits (AI-04, BILL-02). Limits are checked before a model is called. */
@Injectable()
export class AiUsageService {
  constructor(@Inject(DB) private readonly db: AtlasDatabase) {}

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

  private readonly prices = parsePriceTable(process.env.ATLAS_AI_PRICING).table;

  /**
   * Meters one model call: the call itself (counted against the plan allowance), tokens per provider and cost per
   * provider in micro-US-dollars. A model without a configured price is recorded as `ai.cost.unpriced` so spend is
   * never reported as zero by mistake (see pricing.ts).
   */
  async record(
    organizationId: string,
    userId: string,
    provider: ProviderId,
    usage: { inputTokens: number; outputTokens: number },
    model?: string,
  ) {
    const price = lookupPrice(this.prices, provider, model);
    const cost = price
      ? {
          organizationId,
          userId,
          metric: `ai.cost.microusd.${provider}`,
          quantity: costMicroUsd(usage, price),
        }
      : { organizationId, userId, metric: AI_COST_UNPRICED, quantity: 1 };
    await this.db
      .insert(usageEvents)
      .values([
        { organizationId, userId, metric: AI_CALLS, quantity: 1 },
        { organizationId, userId, metric: `ai.tokens.input.${provider}`, quantity: usage.inputTokens },
        { organizationId, userId, metric: `ai.tokens.output.${provider}`, quantity: usage.outputTokens },
        cost,
      ]);
  }

  /**
   * Meters one hosted embedding request. These use their own metrics and do not count against the monthly AI
   * request allowance, which limits conversations and answers, not indexing. `inputTokens` is null when the provider
   * does not report usage (Gemini batch embeddings); the call is still counted and the cost is `unpriced`.
   */
  async recordEmbedding(
    organizationId: string,
    userId: string | null,
    provider: string,
    model: string,
    inputTokens: number | null,
  ) {
    const price = inputTokens === null ? null : lookupPrice(this.prices, provider, model);
    const rows = [{ organizationId, userId, metric: `embedding.calls.${provider}`, quantity: 1 }];
    if (inputTokens !== null)
      rows.push({
        organizationId,
        userId,
        metric: `embedding.tokens.input.${provider}`,
        quantity: inputTokens,
      });
    rows.push(
      price && inputTokens !== null
        ? {
            organizationId,
            userId,
            metric: `embedding.cost.microusd.${provider}`,
            quantity: costMicroUsd({ inputTokens }, price),
          }
        : { organizationId, userId, metric: AI_COST_UNPRICED, quantity: 1 },
    );
    await this.db.insert(usageEvents).values(rows);
  }
}
