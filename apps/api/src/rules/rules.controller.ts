import { Body, Controller, Get, Param, Put } from "@nestjs/common";
import { z } from "zod";
import { CurrentTenant, CurrentUser, RequirePermission } from "../auth/decorators";
import type { ApiTenant, ApiUser } from "../common/request";
import { ZodBody } from "../common/zod.pipe";
import { RulesService } from "./rules.service";

const settingBody = z.object({ enabled: z.boolean(), reason: z.string().trim().max(2000).default("") });

@Controller("orgs/:org/rules")
export class RulesController {
  constructor(private readonly rules: RulesService) {}

  @Get()
  @RequirePermission("org:read")
  list(@CurrentTenant() t: ApiTenant) {
    return this.rules.list(t);
  }

  @Put(":rule")
  @RequirePermission("org:update")
  set(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("rule") rule: string,
    @Body(new ZodBody(settingBody)) body: z.infer<typeof settingBody>,
  ) {
    return this.rules.setEnabled(t, u, rule, body.enabled, body.reason);
  }
}
