import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { activityEvents, ruleSettings, type AtlasDatabase } from "@atlas/db";
import { describeRules, getRule } from "@atlas/domain";
import type { ApiTenant, ApiUser } from "../common/request";
import { DB } from "../database/database.module";

@Injectable()
export class RulesService {
  constructor(@Inject(DB) private readonly db: AtlasDatabase) {}

  async disabledRules(organizationId: string): Promise<string[]> {
    const rows = await this.db
      .select({ ruleId: ruleSettings.ruleId })
      .from(ruleSettings)
      .where(and(eq(ruleSettings.organizationId, organizationId), eq(ruleSettings.enabled, false)));
    return rows.map((r) => r.ruleId).filter((id) => getRule(id)?.canDisable);
  }

  async list(tenant: ApiTenant) {
    const settings = await this.db
      .select()
      .from(ruleSettings)
      .where(eq(ruleSettings.organizationId, tenant.organizationId));
    return {
      rules: describeRules().map((r) => {
        const s = settings.find((x) => x.ruleId === r.id);
        return {
          ...r,
          enabled: s ? s.enabled || !r.canDisable : true,
          setting: s ? { reason: s.reason, updatedAt: s.updatedAt } : null,
        };
      }),
    };
  }

  async setEnabled(tenant: ApiTenant, user: ApiUser, ruleId: string, enabled: boolean, reason: string) {
    const rule = getRule(ruleId);
    if (!rule) throw new NotFoundException("Rule not found");
    if (!rule.canDisable && !enabled)
      throw new BadRequestException({
        code: "rule_required",
        message: `${rule.id} protects the integrity of the architecture model and cannot be disabled.`,
      });
    if (!enabled && reason.trim().length < 10)
      throw new BadRequestException({
        code: "validation",
        message: "Explain why this rule is disabled (at least 10 characters).",
      });
    await this.db
      .insert(ruleSettings)
      .values({ organizationId: tenant.organizationId, ruleId, enabled, reason, updatedById: user.id })
      .onConflictDoUpdate({
        target: [ruleSettings.organizationId, ruleSettings.ruleId],
        set: { enabled, reason, updatedById: user.id, updatedAt: new Date() },
      });
    await this.db.insert(activityEvents).values({
      organizationId: tenant.organizationId,
      actorUserId: user.id,
      action: enabled ? "rules.enabled" : "rules.disabled",
      metadata: { ruleId, ruleVersion: rule.version, reason },
    });
    return this.list(tenant);
  }
}
