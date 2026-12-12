import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  activityEvents,
  aiRuns,
  projects,
  requirementsMessages,
  requirementsRevisions,
  type AtlasDatabase,
} from "@atlas/db";
import {
  analystOutputSchema,
  applyAnalystUpdates,
  applyUserDecision,
  buildOpenQuestions,
  DecisionError,
  emptyRequirements,
  findMissingRequirements,
  requirementsIrSchema,
  requirementsProgress,
  type RequirementsIR,
  type UserDecision,
} from "@atlas/domain";
import { NoProviderError, runAgent, type AgentAttempt } from "../ai/agents";
import { ReplyStreamExtractor } from "../ai/reply-stream";
import { ProviderRegistry } from "../ai/registry";
import { LlmAbortedError, LlmOutputError, LlmProviderError } from "../ai/types";
import { AiUsageService } from "../ai/usage.service";
import type { ApiTenant, ApiUser } from "../common/request";
import { DB } from "../database/database.module";
import { ANALYST_SYSTEM, analystMessages } from "./prompt";

const HISTORY_LIMIT = 30;

/** The caller went away (pressed Stop or closed the tab) while the analyst was working. Nothing was answered. */
export class RequestCancelledError extends Error {
  constructor() {
    super("The request was cancelled.");
    this.name = "RequestCancelledError";
  }
}

export type PostMessageOptions = {
  retry?: boolean;
  /** Receives the analyst's reply text as it is written. Display-only: the stored reply is the validated one. */
  onReplyDelta?: (text: string) => void;
  /** Aborts the model call. The user's message stays saved and can be retried. */
  signal?: AbortSignal;
};

@Injectable()
export class RequirementsService {
  constructor(
    @Inject(DB) private readonly db: AtlasDatabase,
    private readonly registry: ProviderRegistry,
    private readonly usage: AiUsageService,
  ) {}

  /** Tenant-filtered project lookup: another tenant's project is indistinguishable from a missing one. */
  private async project(tenant: ApiTenant, slug: string) {
    const [p] = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.organizationId, tenant.organizationId), eq(projects.slug, slug)))
      .limit(1);
    if (!p) throw new NotFoundException("Project not found");
    return p;
  }

  private async latest(projectId: string): Promise<{ ir: RequirementsIR; revision: number }> {
    const [row] = await this.db
      .select({ ir: requirementsRevisions.ir, revision: requirementsRevisions.revision })
      .from(requirementsRevisions)
      .where(eq(requirementsRevisions.projectId, projectId))
      .orderBy(desc(requirementsRevisions.revision))
      .limit(1);
    if (!row) return { ir: emptyRequirements(projectId), revision: 0 };
    return { ir: requirementsIrSchema.parse(row.ir), revision: row.revision };
  }

  private view(ir: RequirementsIR) {
    return {
      ir,
      revision: ir.revision,
      missing: findMissingRequirements(ir),
      openQuestions: ir.openQuestions,
      progress: requirementsProgress(ir),
    };
  }

  async state(tenant: ApiTenant, slug: string) {
    const p = await this.project(tenant, slug);
    const { ir } = await this.latest(p.id);
    const messages = await this.db
      .select({
        id: requirementsMessages.id,
        role: requirementsMessages.role,
        content: requirementsMessages.content,
        meta: requirementsMessages.meta,
        createdAt: requirementsMessages.createdAt,
      })
      .from(requirementsMessages)
      .where(eq(requirementsMessages.projectId, p.id))
      .orderBy(asc(requirementsMessages.createdAt));
    const ai = this.registry.forRole("analyst").map((x) => x.id);
    return {
      project: { slug: p.slug, name: p.name, archived: Boolean(p.archivedAt) },
      ai: { analystAvailable: ai.length > 0 },
      messages,
      ...this.view(ir),
    };
  }

  /** Appends a revision; the unique (project, revision) index turns concurrent writes into a 409. */
  private async saveRevision(
    tenant: ApiTenant,
    projectId: string,
    ir: RequirementsIR,
    source: "ai_extraction" | "user_decision",
    changes: Record<string, unknown>,
    userId: string,
  ) {
    try {
      await this.db.insert(requirementsRevisions).values({
        organizationId: tenant.organizationId,
        projectId,
        revision: ir.revision,
        ir: ir as unknown as Record<string, unknown>,
        source,
        changes,
        createdById: userId,
      });
    } catch (err) {
      if (
        (err as { cause?: { code?: string }; code?: string }).cause?.code === "23505" ||
        (err as { code?: string }).code === "23505"
      ) {
        throw new ConflictException("Requirements changed in the meantime. Reload and try again.");
      }
      throw err;
    }
    await this.db
      .update(projects)
      .set({ updatedAt: new Date() })
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, tenant.organizationId)));
  }

  /**
   * Posts a user message and runs the analyst. With `retry`, no new message is stored: the analyst runs again on
   * the latest message when it has no answer yet (after `ai_unavailable`, which keeps the user's message).
   */
  async postMessage(
    tenant: ApiTenant,
    user: ApiUser,
    slug: string,
    content: string,
    opts: PostMessageOptions = {},
  ) {
    const p = await this.project(tenant, slug);
    if (p.archivedAt) throw new BadRequestException("Restore this project before editing its requirements.");
    if (!this.registry.forRole("analyst").length) {
      throw new HttpException(
        {
          code: "ai_not_configured",
          message:
            "No AI provider is configured. An administrator must add an API key and model for at least one provider.",
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    await this.usage.assertWithinLimit(tenant.organizationId, tenant.planKey);

    let userMsg: { id: string };
    if (opts.retry) {
      const [last] = await this.db
        .select({ id: requirementsMessages.id, role: requirementsMessages.role })
        .from(requirementsMessages)
        .where(eq(requirementsMessages.projectId, p.id))
        .orderBy(desc(requirementsMessages.createdAt))
        .limit(1);
      if (!last || last.role !== "user")
        throw new BadRequestException("There is no unanswered message to retry.");
      userMsg = last;
    } else {
      const [inserted] = await this.db
        .insert(requirementsMessages)
        .values({
          organizationId: tenant.organizationId,
          projectId: p.id,
          role: "user",
          content,
          authorUserId: user.id,
        })
        .returning();
      userMsg = inserted!;
    }
    const history = (
      await this.db
        .select({
          id: requirementsMessages.id,
          role: requirementsMessages.role,
          content: requirementsMessages.content,
        })
        .from(requirementsMessages)
        .where(eq(requirementsMessages.projectId, p.id))
        .orderBy(desc(requirementsMessages.createdAt))
        .limit(HISTORY_LIMIT)
    ).reverse();

    const { ir: current } = await this.latest(p.id);
    let result;
    const replyText = new ReplyStreamExtractor();
    const onText = opts.onReplyDelta
      ? (chunk: string) => {
          const piece = replyText.push(chunk);
          if (piece) opts.onReplyDelta!(piece);
        }
      : undefined;
    try {
      result = await runAgent(
        this.registry,
        "analyst",
        {
          system: ANALYST_SYSTEM,
          messages: analystMessages(current, history),
          schema: analystOutputSchema,
          schemaName: "requirements_update",
          maxOutputTokens: 2048,
          signal: opts.signal,
        },
        { onText },
      );
    } catch (err) {
      if (err instanceof LlmAbortedError) {
        await this.db.insert(aiRuns).values({
          organizationId: tenant.organizationId,
          projectId: p.id,
          role: "analyst",
          outcome: "cancelled",
          attempts: [{ outcome: "cancelled" }],
          createdById: user.id,
        });
        throw new RequestCancelledError();
      }
      const attempts = (err as { attemptsLog?: AgentAttempt[] }).attemptsLog ?? [];
      await this.db.insert(aiRuns).values({
        organizationId: tenant.organizationId,
        projectId: p.id,
        role: "analyst",
        outcome: err instanceof LlmOutputError ? "invalid_output" : "provider_error",
        attempts,
        createdById: user.id,
      });
      if (err instanceof NoProviderError)
        throw new HttpException(
          { code: "ai_not_configured", message: err.message },
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      if (err instanceof LlmProviderError || err instanceof LlmOutputError) {
        throw new HttpException(
          {
            code: "ai_unavailable",
            message: "The AI providers could not produce a valid answer. Your message was saved; try again.",
            retryable: true,
          },
          HttpStatus.BAD_GATEWAY,
        );
      }
      throw err;
    }

    const revision = current.revision + 1;
    const userMessages = history
      .filter((m) => m.role === "user")
      .map((m) => ({ id: m.id, content: m.content }));
    const {
      ir: updated,
      applied,
      skipped,
    } = applyAnalystUpdates(current, result.data.updates, userMessages, revision);
    const withQuestions: RequirementsIR = {
      ...updated,
      openQuestions: buildOpenQuestions(updated, result.data.questions),
    };

    await this.saveRevision(
      tenant,
      p.id,
      withQuestions,
      "ai_extraction",
      { applied, skipped, messageId: userMsg!.id },
      user.id,
    );
    const [assistant] = await this.db
      .insert(requirementsMessages)
      .values({
        organizationId: tenant.organizationId,
        projectId: p.id,
        role: "assistant",
        content: result.data.reply,
        meta: {
          provider: result.provider,
          model: result.model,
          attempts: result.attemptsLog,
          applied,
          skipped,
          revision,
          questions: withQuestions.openQuestions,
        },
      })
      .returning();
    await this.db.insert(aiRuns).values({
      organizationId: tenant.organizationId,
      projectId: p.id,
      role: "analyst",
      provider: result.provider,
      model: result.model,
      inputTokens: result.usage.inputTokens,
      outputTokens: result.usage.outputTokens,
      outcome: "ok",
      attempts: result.attemptsLog,
      createdById: user.id,
    });
    await this.usage.record(tenant.organizationId, user.id, result.provider, result.usage, result.model);
    await this.db.insert(activityEvents).values({
      organizationId: tenant.organizationId,
      projectId: p.id,
      actorUserId: user.id,
      action: "requirements.extracted",
      metadata: { revision, applied: applied.length, provider: result.provider },
    });
    return { message: assistant, applied, skipped, ...this.view(withQuestions) };
  }

  async decide(tenant: ApiTenant, user: ApiUser, slug: string, decision: UserDecision) {
    const p = await this.project(tenant, slug);
    if (p.archivedAt) throw new BadRequestException("Restore this project before editing its requirements.");
    const { ir: current } = await this.latest(p.id);
    let next: RequirementsIR;
    try {
      next = applyUserDecision(current, decision, user.id, new Date(), current.revision + 1);
    } catch (err) {
      if (err instanceof DecisionError)
        throw new BadRequestException({ code: "validation", message: err.message });
      throw err;
    }
    next = {
      ...next,
      openQuestions: buildOpenQuestions(
        next,
        current.openQuestions.map((q) => ({ path: q.field, question: q.question })),
      ),
    };
    await this.saveRevision(tenant, p.id, next, "user_decision", { decision }, user.id);
    await this.db.insert(activityEvents).values({
      organizationId: tenant.organizationId,
      projectId: p.id,
      actorUserId: user.id,
      action: `requirements.${decision.action}`,
      metadata: { path: decision.path, revision: next.revision },
    });
    return this.view(next);
  }

  async revisions(tenant: ApiTenant, slug: string) {
    const p = await this.project(tenant, slug);
    const rows = await this.db
      .select({
        revision: requirementsRevisions.revision,
        source: requirementsRevisions.source,
        changes: requirementsRevisions.changes,
        createdAt: requirementsRevisions.createdAt,
        createdById: requirementsRevisions.createdById,
      })
      .from(requirementsRevisions)
      .where(eq(requirementsRevisions.projectId, p.id))
      .orderBy(desc(requirementsRevisions.revision));
    return { revisions: rows };
  }

  async revision(tenant: ApiTenant, slug: string, n: number) {
    const p = await this.project(tenant, slug);
    const [row] = await this.db
      .select()
      .from(requirementsRevisions)
      .where(and(eq(requirementsRevisions.projectId, p.id), eq(requirementsRevisions.revision, n)))
      .limit(1);
    if (!row) throw new NotFoundException("Revision not found");
    return {
      revision: row.revision,
      source: row.source,
      changes: row.changes,
      ir: row.ir,
      createdAt: row.createdAt,
    };
  }

  /** Count used by tests and the UI. */
  async messageCount(projectId: string) {
    const [r] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(requirementsMessages)
      .where(eq(requirementsMessages.projectId, projectId));
    return r?.n ?? 0;
  }
}
