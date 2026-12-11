import { Controller, Get, Header, HttpCode, Param, ParseIntPipe, Post, StreamableFile } from "@nestjs/common";
import { CurrentTenant, CurrentUser, RequirePermission } from "../auth/decorators";
import type { ApiTenant, ApiUser } from "../common/request";
import { TerraformService } from "./terraform.service";

/** Terraform generation for an approved architecture version (TF-01). Reads need project:read, generating project:update. */
@Controller("orgs/:org/projects/:project/architecture/versions/:version/terraform")
export class TerraformController {
  constructor(private readonly service: TerraformService) {}

  @Post()
  @HttpCode(201)
  @RequirePermission("project:update")
  generate(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Param("version", ParseIntPipe) v: number,
  ) {
    return this.service.generate(t, u, project, v);
  }

  @Get()
  @RequirePermission("project:read")
  files(
    @CurrentTenant() t: ApiTenant,
    @Param("project") project: string,
    @Param("version", ParseIntPipe) v: number,
  ) {
    return this.service.files(t, project, v);
  }

  @Get("archive.zip")
  @RequirePermission("project:read")
  @Header("Content-Type", "application/zip")
  @Header("Cache-Control", "no-store")
  async archive(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Param("project") project: string,
    @Param("version", ParseIntPipe) v: number,
  ) {
    const { fileName, data } = await this.service.archive(t, u, project, v);
    return new StreamableFile(data, {
      type: "application/zip",
      disposition: `attachment; filename="${fileName}"`,
      length: data.length,
    });
  }
}
