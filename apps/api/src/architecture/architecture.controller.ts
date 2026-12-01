import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post } from "@nestjs/common";
import { z } from "zod";
import { architectureEditSchema, LAYERS, prioritiesSchema } from "@atlas/domain";
import { CurrentTenant, CurrentUser, RequirePermission } from "../auth/decorators";
import type { ApiTenant, ApiUser } from "../common/request";
import { ZodBody } from "../common/zod.pipe";
import { ArchitectureService } from "./architecture.service";

const prioritiesBody = z.object({ priorities: prioritiesSchema.default({}) });
const decisionBody = z.object({
  action: z.enum(["select", "reject", "reconsider"]),
  rationale: z.string().trim().max(2000).default(""),
});
const editBody = z.object({
  edits: z.array(architectureEditSchema).min(1).max(200),
  rationale: z.string().trim().max(2000).default(""),
});
const approveBody = z.object({ rationale: z.string().trim().max(2000).default("") });
const restoreBody = z.object({ rationale: z.string().trim().max(2000).default("") });
const combineBody = z.object({
  base: z.number().int().positive(),
  donor: z.number().int().positive(),
  take: z.array(z.enum(LAYERS)).min(1).max(3),
  rationale: z.string().trim().max(2000).default(""),
});
const importBody = z.object({
  fileName: z.string().trim().min(1).max(200),
  xml: z.string().min(1, "The file is empty").max(1_500_000, "The diagram is larger than 1.5 MB"),
});
const commentBody = z.object({ body: z.string().trim().min(1, "Write a comment").max(4000) });

@Controller("orgs/:org/projects/:project")
export class ArchitectureController {
  constructor(private readonly service: ArchitectureService) {}

  @Post("requirements/approve")
  @HttpCode(201)
  @RequirePermission("project:update")
  approveRequirements(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
  ) {
    return this.service.approveRequirements(t, u, project);
  }

  @Get("architecture")
  @RequirePermission("project:read")
  overview(@CurrentTenant() t: ApiTenant, @Param("project") project: string) {
    return this.service.overview(t, project);
  }

  @Post("architecture/alternatives")
  @HttpCode(201)
  @RequirePermission("project:update")
  generate(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Body(new ZodBody(prioritiesBody)) body: z.infer<typeof prioritiesBody>,
  ) {
    return this.service.generate(t, u, project, body.priorities);
  }

  @Post("architecture/rescore")
  @HttpCode(201)
  @RequirePermission("project:update")
  rescore(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Body(new ZodBody(prioritiesBody)) body: z.infer<typeof prioritiesBody>,
  ) {
    return this.service.rescore(t, u, project, body.priorities);
  }

  @Get("architecture/versions/:version")
  @RequirePermission("project:read")
  version(
    @CurrentTenant() t: ApiTenant,
    @Param("project") project: string,
    @Param("version", ParseIntPipe) v: number,
  ) {
    return this.service.getVersion(t, project, v);
  }

  @Get("architecture/compare/:a/:b")
  @RequirePermission("project:read")
  compare(
    @CurrentTenant() t: ApiTenant,
    @Param("project") project: string,
    @Param("a", ParseIntPipe) a: number,
    @Param("b", ParseIntPipe) b: number,
  ) {
    return this.service.compare(t, project, a, b);
  }

  @Post("architecture/versions/:version/decisions")
  @HttpCode(201)
  @RequirePermission("project:update")
  decide(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Param("version", ParseIntPipe) v: number,
    @Body(new ZodBody(decisionBody)) body: z.infer<typeof decisionBody>,
  ) {
    return this.service.decideAlternative(t, u, project, v, body.action, body.rationale);
  }

  @Post("architecture/versions/:version/edits")
  @HttpCode(201)
  @RequirePermission("project:update")
  edit(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Param("version", ParseIntPipe) v: number,
    @Body(new ZodBody(editBody)) body: z.infer<typeof editBody>,
  ) {
    return this.service.edit(t, u, project, v, body.edits, body.rationale);
  }

  @Post("architecture/versions/:version/approve")
  @HttpCode(201)
  @RequirePermission("project:update")
  approve(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Param("version", ParseIntPipe) v: number,
    @Body(new ZodBody(approveBody)) body: z.infer<typeof approveBody>,
  ) {
    return this.service.approve(t, u, project, v, body.rationale);
  }

  @Post("architecture/versions/:version/restore")
  @HttpCode(201)
  @RequirePermission("project:update")
  restore(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Param("version", ParseIntPipe) v: number,
    @Body(new ZodBody(restoreBody)) body: z.infer<typeof restoreBody>,
  ) {
    return this.service.restore(t, u, project, v, body.rationale);
  }

  @Post("architecture/combine")
  @HttpCode(201)
  @RequirePermission("project:update")
  combine(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Body(new ZodBody(combineBody)) body: z.infer<typeof combineBody>,
  ) {
    return this.service.combine(t, u, project, body);
  }

  @Post("architecture/import")
  @HttpCode(201)
  @RequirePermission("project:update")
  import(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Body(new ZodBody(importBody)) body: z.infer<typeof importBody>,
  ) {
    return this.service.importDrawio(t, u, project, body);
  }

  @Get("architecture/decisions")
  @RequirePermission("project:read")
  decisions(@CurrentTenant() t: ApiTenant, @Param("project") project: string) {
    return this.service.decisions(t, project);
  }

  @Post("architecture/decisions/:decision/comments")
  @HttpCode(201)
  @RequirePermission("project:read")
  comment(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Param("decision", ParseUUIDPipe) decision: string,
    @Body(new ZodBody(commentBody)) body: z.infer<typeof commentBody>,
  ) {
    return this.service.comment(t, u, project, decision, body.body);
  }
}
