import { HttpException, HttpStatus, Inject, Injectable } from "@nestjs/common";
import { and, eq, gte, sql } from "drizzle-orm";
import { usageEvents, type AtlasDatabase } from "@atlas/db";
import { getPlan, limitFor } from "@atlas/domain";
import { DB } from "../database/database.module";
import type { ProviderId } from "./types";

export const AI_CALLS = "ai.calls";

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

  async record(
    organizationId: string,
    userId: string,
    provider: ProviderId,
    usage: { inputTokens: number; outputTokens: number },
  ) {
    await this.db.insert(usageEvents).values([
      { organizationId, userId, metric: AI_CALLS, quantity: 1 },
      { organizationId, userId, metric: `ai.tokens.input.${provider}`, quantity: usage.inputTokens },
      { organizationId, userId, metric: `ai.tokens.output.${provider}`, quantity: usage.outputTokens },
    ]);
  }
}
