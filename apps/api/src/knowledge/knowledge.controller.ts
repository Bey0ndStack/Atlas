import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { z } from "zod";
import { KNOWLEDGE_KINDS } from "@atlas/domain";
import { CurrentTenant, CurrentUser, RequirePermission } from "../auth/decorators";
import type { ApiTenant, ApiUser } from "../common/request";
import { ZodBody } from "../common/zod.pipe";
import { KnowledgeService } from "./knowledge.service";

const sourceBody = z
  .object({
    name: z.string().trim().min(2, "Give the source a name").max(200),
    url: z.string().trim().url().max(2000).optional(),
    content: z
      .string()
      .min(40, "Paste at least a few sentences")
      .max(500_000, "Documents are limited to 500 KB")
      .optional(),
    kind: z.enum(KNOWLEDGE_KINDS).optional(),
    publisher: z.string().trim().max(120).optional(),
    docType: z.string().trim().max(80).optional(),
    version: z.string().trim().max(80).optional(),
  })
  .refine((b) => Boolean(b.url) !== Boolean(b.content), {
    message: "Provide either a URL or the document text",
    path: ["url"],
  });
const askBody = z.object({ question: z.string().trim().min(3).max(1000) });

@Controller("orgs/:org/knowledge")
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get("status")
  @RequirePermission("org:read")
  status(@CurrentTenant() t: ApiTenant) {
    return this.knowledge.status(t);
  }

  @Get("sources")
  @RequirePermission("org:read")
  sources(@CurrentTenant() t: ApiTenant) {
    return this.knowledge.listSources(t);
  }

  @Post("sources")
  @HttpCode(201)
  @RequirePermission("org:update")
  create(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Body(new ZodBody(sourceBody)) body: z.infer<typeof sourceBody>,
  ) {
    return this.knowledge.createSource(t, u, body);
  }

  @Post("sources/:id/ingest")
  @HttpCode(201)
  @RequirePermission("org:update")
  ingest(@CurrentTenant() t: ApiTenant, @CurrentUser() u: ApiUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.knowledge.reingest(t, u, id);
  }

  @Delete("sources/:id")
  @RequirePermission("org:update")
  remove(@CurrentTenant() t: ApiTenant, @CurrentUser() u: ApiUser, @Param("id", ParseUUIDPipe) id: string) {
    return this.knowledge.deleteSource(t, u, id);
  }

  @Get("jobs")
  @RequirePermission("org:read")
  jobs(@CurrentTenant() t: ApiTenant) {
    return this.knowledge.jobs(t);
  }

  @Get("search")
  @RequirePermission("org:read")
  search(
    @CurrentTenant() t: ApiTenant,
    @Query("q") q = "",
    @Query("limit") limit?: string,
    @Query("kind") kind?: string | string[],
    @Query("sourceId") sourceId?: string,
  ) {
    if (!q.trim()) return { hits: [], model: null };
    return this.knowledge.search(t, q.slice(0, 500), {
      limit: limit ? Number(limit) : undefined,
      kinds: kind ? (Array.isArray(kind) ? kind : [kind]) : undefined,
      sourceId: sourceId && /^[0-9a-f-]{36}$/.test(sourceId) ? sourceId : undefined,
    });
  }

  @Post("ask")
  @HttpCode(201)
  @RequirePermission("org:read")
  ask(
    @CurrentTenant() t: ApiTenant,
    @CurrentUser() u: ApiUser,
    @Body(new ZodBody(askBody)) body: z.infer<typeof askBody>,
  ) {
    return this.knowledge.ask(t, u, body.question);
  }
}
