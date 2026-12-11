import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post } from "@nestjs/common";
import { z } from "zod";
import { userDecisionSchema, type UserDecision } from "@atlas/domain";
import { CurrentTenant, CurrentUser, RequirePermission } from "../auth/decorators";
import type { ApiTenant, ApiUser } from "../common/request";
import { ZodBody } from "../common/zod.pipe";
import { RequirementsService } from "./requirements.service";

const messageSchema = z.object({ content: z.string().trim().min(1, "Write a message").max(8000) });

@Controller("orgs/:org/projects/:project/requirements")
export class RequirementsController {
  constructor(private readonly service: RequirementsService) {}

  @Get()
  @RequirePermission("project:read")
  state(@CurrentTenant() tenant: ApiTenant, @Param("project") project: string) {
    return this.service.state(tenant, project);
  }

  @Post("messages")
  @HttpCode(201)
  @RequirePermission("project:update")
  message(
    @CurrentTenant() tenant: ApiTenant,
    @CurrentUser() user: ApiUser,
    @Param("project") project: string,
    @Body(new ZodBody(messageSchema)) body: z.infer<typeof messageSchema>,
  ) {
    return this.service.postMessage(tenant, user, project, body.content);
  }

  /** Re-runs the analyst on the latest unanswered message (e.g. after ai_unavailable) without storing a duplicate. */
  @Post("messages/retry")
  @HttpCode(201)
  @RequirePermission("project:update")
  retry(@CurrentTenant() tenant: ApiTenant, @CurrentUser() user: ApiUser, @Param("project") project: string) {
    return this.service.postMessage(tenant, user, project, "", { retry: true });
  }

  @Post("decisions")
  @HttpCode(201)
  @RequirePermission("project:update")
  decide(
    @CurrentTenant() tenant: ApiTenant,
    @CurrentUser() user: ApiUser,
    @Param("project") project: string,
    @Body(new ZodBody(userDecisionSchema)) body: UserDecision,
  ) {
    return this.service.decide(tenant, user, project, body);
  }

  @Get("revisions")
  @RequirePermission("project:read")
  revisions(@CurrentTenant() tenant: ApiTenant, @Param("project") project: string) {
    return this.service.revisions(tenant, project);
  }

  @Get("revisions/:revision")
  @RequirePermission("project:read")
  revision(
    @CurrentTenant() tenant: ApiTenant,
    @Param("project") project: string,
    @Param("revision", ParseIntPipe) n: number,
  ) {
    return this.service.revision(tenant, project, n);
  }
}
