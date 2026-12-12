import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Param,
  ParseIntPipe,
  Post,
  Res,
} from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { userDecisionSchema, type UserDecision } from "@atlas/domain";
import { CurrentTenant, CurrentUser, RequirePermission } from "../auth/decorators";
import type { ApiTenant, ApiUser } from "../common/request";
import { SseWriter } from "../common/sse-response";
import { ZodBody } from "../common/zod.pipe";
import { RequestCancelledError, RequirementsService, type PostMessageOptions } from "./requirements.service";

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

  /**
   * Same as POST messages, but streams the analyst's reply while it is written (Server-Sent Events):
   *   event: delta  {"text": "…"}      new reply text, in order, display-only
   *   event: done   {…state}           the validated, stored result; identical to the JSON endpoint's body
   *   event: error  {code,message,…}   a failure after streaming began (earlier failures use normal HTTP errors)
   * The user's message is saved before the model runs, so a cancelled or failed stream can be retried.
   */
  @Post("messages/stream")
  @RequirePermission("project:update")
  async messageStream(
    @CurrentTenant() tenant: ApiTenant,
    @CurrentUser() user: ApiUser,
    @Param("project") project: string,
    @Body(new ZodBody(messageSchema)) body: z.infer<typeof messageSchema>,
    @Res() res: Response,
  ) {
    await this.pipe(res, (opts) => this.service.postMessage(tenant, user, project, body.content, opts));
  }

  /** Streaming variant of messages/retry: re-runs the analyst on the unanswered message and streams the reply. */
  @Post("messages/retry/stream")
  @RequirePermission("project:update")
  async retryStream(
    @CurrentTenant() tenant: ApiTenant,
    @CurrentUser() user: ApiUser,
    @Param("project") project: string,
    @Res() res: Response,
  ) {
    await this.pipe(res, (opts) =>
      this.service.postMessage(tenant, user, project, "", { ...opts, retry: true }),
    );
  }

  private async pipe(res: Response, run: (opts: PostMessageOptions) => Promise<unknown>) {
    const abort = new AbortController();
    // The client went away before we finished: stop paying for tokens nobody will read.
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });
    const sse = new SseWriter(res);
    try {
      const result = await run({
        onReplyDelta: (text) => sse.send("delta", { text }),
        signal: abort.signal,
      });
      sse.send("done", result);
    } catch (err) {
      if (err instanceof RequestCancelledError) return;
      // Nothing streamed yet: let Nest answer with the ordinary JSON error and status.
      if (!sse.hasStarted) throw err;
      sse.send("error", streamError(err));
    } finally {
      sse.end();
    }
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

/** Error payload for the stream's `error` event, same shape as the JSON error bodies (code, message, retryable). */
function streamError(err: unknown) {
  if (err instanceof HttpException) {
    const r = err.getResponse();
    const body = typeof r === "string" ? { message: r } : (r as Record<string, unknown>);
    return { status: err.getStatus(), ...body };
  }
  return {
    status: 500,
    code: "internal",
    message: "Something went wrong. Your message is saved; try again.",
  };
}
