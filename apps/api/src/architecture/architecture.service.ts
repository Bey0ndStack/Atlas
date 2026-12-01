import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { inflateRawSync } from "node:zlib";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  activityEvents,
  aiRuns,
  architectureAlternativeSets,
  architectureDecisions,
  architectureVersions,
  decisionComments,
  projects,
  requirementsRevisions,
  users,
  type AtlasDatabase,
} from "@atlas/db";
import {
  AlternativesBlockedError,
  CombineError,
  DrawioImportError,
  combineArchitectures,
  costProfile,
  importDrawio,
  type ArchitectureIR,
  requirementFacts,
  type ValidateOptions,
  type Layer,
  ArchitectureEditError,
  applyArchitectureEdits,
  applyNarrative,
  architectNarrativeSchema,
  architectureIrSchema,
  diffArchitectures,
  findMissingRequirements,
  generateAlternatives,
  requirementsIrSchema,
  reviewSchema,
  scorePattern,
  validateArchitecture,
  type ArchitectureEdit,
  type GeneratedAlternative,
  type PatternId,
  type Priorities,
  type RequirementsIR,
} from "@atlas/domain";
import { runAgent, runPanel, type AgentResult } from "../ai/agents";
import { ProviderRegistry } from "../ai/registry";
import { RulesService } from "../rules/rules.service";
import { LlmOutputError, LlmProviderError } from "../ai/types";
import { AiUsageService } from "../ai/usage.service";
import type { ApiTenant, ApiUser } from "../common/request";
import { DB } from "../database/database.module";
import { ARCHITECT_SYSTEM, architectMessages, REVIEWER_SYSTEM, reviewerMessages } from "./prompts";

type VersionRow = typeof architectureVersions.$inferSelect;

const isUnique = (err: unknown) =>
  (err as { cause?: { code?: string } }).cause?.code === "23505" ||
  (err as { code?: string }).code === "23505";

@Injectable()
export class ArchitectureService {
  constructor(
    @Inject(DB) private readonly db: AtlasDatabase,
    private readonly registry: ProviderRegistry,
    private readonly usage: AiUsageService,
    private readonly rules: RulesService,
  ) {}

  /**
   * Validation context (M5): findings always reflect the latest requirements and the organization's rule settings,
   * so a change to either revalidates every version the next time it is read.
   */
  async validationOptions(tenant: ApiTenant, projectId: string): Promise<ValidateOptions> {
    const latest = await this.requirementsAt(projectId);
    return {
      requirements: requirementFacts(latest?.ir),
      disabledRules: await this.rules.disabledRules(tenant.organizationId),
    };
  }

  // ── helpers ──────────────────────────────────────────────────────────────
  async project(tenant: ApiTenant, slug: string) {
    const [p] = await this.db
      .select()
      .from(projects)
      .where(and(eq(projects.organizationId, tenant.organizationId), eq(projects.slug, slug)))
      .limit(1);
    if (!p) throw new NotFoundException("Project not found");
    return p;
  }

  private writable(p: { archivedAt: Date | null }) {
    if (p.archivedAt) throw new BadRequestException("Restore this project before changing its architecture.");
  }

  private async requirementsAt(
    projectId: string,
    revision?: number,
  ): Promise<{ ir: RequirementsIR; revision: number } | null> {
    const q = this.db
      .select({ ir: requirementsRevisions.ir, revision: requirementsRevisions.revision })
      .from(requirementsRevisions)
      .where(
        revision === undefined
          ? eq(requirementsRevisions.projectId, projectId)
          : and(eq(requirementsRevisions.projectId, projectId), eq(requirementsRevisions.revision, revision)),
      )
      .orderBy(desc(requirementsRevisions.revision))
      .limit(1);
    const [row] = await q;
    return row ? { ir: requirementsIrSchema.parse(row.ir), revision: row.revision } : null;
  }

  private async nextVersion(projectId: string) {
    const [r] = await this.db
      .select({ n: sql<number>`coalesce(max(${architectureVersions.version}), 0)::int` })
      .from(architectureVersions)
      .where(eq(architectureVersions.projectId, projectId));
    return (r?.n ?? 0) + 1;
  }

  async version(tenant: ApiTenant, projectId: string, v: number): Promise<VersionRow> {
    const [row] = await this.db
      .select()
      .from(architectureVersions)
      .where(
        and(
          eq(architectureVersions.organizationId, tenant.organizationId),
          eq(architectureVersions.projectId, projectId),
          eq(architectureVersions.version, v),
        ),
      )
      .limit(1);
    if (!row) throw new NotFoundException("Architecture version not found");
    return row;
  }

  private async decide(
    tenant: ApiTenant,
    projectId: string,
    user: ApiUser,
    kind: string,
    opts: { version?: number; setId?: string; rationale?: string; details?: Record<string, unknown> } = {},
  ) {
    const [d] = await this.db
      .insert(architectureDecisions)
      .values({
        organizationId: tenant.organizationId,
        projectId,
        kind,
        version: opts.version ?? null,
        alternativeSetId: opts.setId ?? null,
        rationale: opts.rationale ?? "",
        details: opts.details ?? {},
        actorUserId: user.id,
      })
      .returning();
    await this.db.insert(activityEvents).values({
      organizationId: tenant.organizationId,
      projectId,
      actorUserId: user.id,
      action: `architecture.${kind}`,
      metadata: { version: opts.version ?? null },
    });
    return d!;
  }

  private async setStage(
    tenant: ApiTenant,
    projectId: string,
    stage: "ARCHITECTURE" | "DESIGN" | "VALIDATION",
  ) {
    await this.db
      .update(projects)
      .set({ stage, updatedAt: new Date() })
      .where(and(eq(projects.id, projectId), eq(projects.organizationId, tenant.organizationId)));
  }

  /** Patterns the user rejected and has not reconsidered stay out of later agent runs. */
  private async rejectedPatterns(projectId: string): Promise<Set<PatternId>> {
    const rows = await this.db
      .select({ kind: architectureDecisions.kind, details: architectureDecisions.details })
      .from(architectureDecisions)
      .where(
        and(
          eq(architectureDecisions.projectId, projectId),
          inArray(architectureDecisions.kind, ["reject", "reconsider"]),
        ),
      )
      .orderBy(asc(architectureDecisions.createdAt));
    const out = new Set<PatternId>();
    for (const r of rows) {
      const pattern = r.details.pattern as PatternId | undefined;
      if (!pattern) continue;
      if (r.kind === "reject") out.add(pattern);
      else out.delete(pattern);
    }
    return out;
  }

  // ── requirements approval ────────────────────────────────────────────────
  async approveRequirements(tenant: ApiTenant, user: ApiUser, slug: string) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    const req = await this.requirementsAt(p.id);
    if (!req) throw new BadRequestException({ code: "validation", message: "Describe the system first." });
    const missing = findMissingRequirements(req.ir);
    if (missing.length)
      throw new BadRequestException({
        code: "requirements_incomplete",
        message: `Resolve the critical requirements first: ${missing.map((m) => m.path).join(", ")}.`,
        missing,
      });
    await this.db
      .update(projects)
      .set({ approvedRequirementsRevision: req.revision, updatedAt: new Date() })
      .where(and(eq(projects.id, p.id), eq(projects.organizationId, tenant.organizationId)));
    await this.decide(tenant, p.id, user, "approve_requirements", {
      details: { requirementsRevision: req.revision },
    });
    return { approvedRequirementsRevision: req.revision };
  }

  // ── read model ───────────────────────────────────────────────────────────
  async overview(tenant: ApiTenant, slug: string) {
    const p = await this.project(tenant, slug);
    const latestReq = await this.requirementsAt(p.id);
    const [set] = await this.db
      .select()
      .from(architectureAlternativeSets)
      .where(eq(architectureAlternativeSets.projectId, p.id))
      .orderBy(desc(architectureAlternativeSets.createdAt))
      .limit(1);
    const versions = await this.db
      .select({
        version: architectureVersions.version,
        label: architectureVersions.label,
        status: architectureVersions.status,
        source: architectureVersions.source,
        pattern: architectureVersions.pattern,
        parentVersion: architectureVersions.parentVersion,
        alternativeSetId: architectureVersions.alternativeSetId,
        requirementsRevision: architectureVersions.requirementsRevision,
        rank: architectureVersions.rank,
        summary: architectureVersions.summary,
        score: architectureVersions.score,
        findings: architectureVersions.findings,
        createdAt: architectureVersions.createdAt,
      })
      .from(architectureVersions)
      .where(eq(architectureVersions.projectId, p.id))
      .orderBy(desc(architectureVersions.version));
    const alternatives = set
      ? versions
          .filter((v) => v.alternativeSetId === set.id && v.source === "ai_alternative")
          .sort((a, b) => (a.rank ?? 9) - (b.rank ?? 9))
      : [];
    // The newest version the user is working on: an edit, a selection or the approved one.
    const working = versions.find(
      (v) => v.status === "approved" || v.status === "draft" || v.status === "selected",
    );
    return {
      project: { slug: p.slug, stage: p.stage, archived: Boolean(p.archivedAt) },
      requirements: {
        latestRevision: latestReq?.revision ?? 0,
        approvedRevision: p.approvedRequirementsRevision,
        missing: latestReq ? findMissingRequirements(latestReq.ir).map((m) => m.path) : [],
        stale:
          p.approvedRequirementsRevision !== null &&
          latestReq !== null &&
          latestReq.revision > p.approvedRequirementsRevision,
      },
      ai: {
        architectAvailable: this.registry.forRole("architect").length > 0,
        reviewerAvailable: this.registry.forRole("reviewer").length > 0,
      },
      set: set
        ? {
            id: set.id,
            requirementsRevision: set.requirementsRevision,
            priorities: set.priorities,
            status: set.status,
            agentReport: set.agentReport,
            createdAt: set.createdAt,
          }
        : null,
      alternatives,
      working: working ? { version: working.version, status: working.status, label: working.label } : null,
      approval: await this.approvalWithValidation(tenant, p.id, versions, latestReq?.revision ?? 0),
      versions: versions.map(({ summary: _s, score: _sc, findings, ...v }) => ({
        ...v,
        findingCount: (findings as unknown[]).length,
      })),
    };
  }

  async getVersion(tenant: ApiTenant, slug: string, v: number) {
    const p = await this.project(tenant, slug);
    const row = await this.version(tenant, p.id, v);
    const ir = architectureIrSchema.parse(row.ir);
    const validationContext = await this.validationOptions(tenant, p.id);
    const validation = validateArchitecture(ir, validationContext);
    // Findings stored when the version was saved can differ from today's (new rules, changed requirements or
    // rule settings); the UI shows current findings and flags that the saved ones are stale.
    const key = (f: { id: string; ruleVersion?: number; blocking: boolean }) =>
      `${f.id}@${f.ruleVersion ?? 1}:${f.blocking}`;
    const stored = (row.findings as { id: string; ruleVersion?: number; blocking: boolean }[])
      .map(key)
      .sort()
      .join("|");
    const current = validation.findings.map(key).sort().join("|");
    return {
      ...row,
      ir,
      findings: validation.findings,
      generatable: validation.generatable,
      validationContext,
      storedFindingsStale: stored !== current,
    };
  }

  async compare(tenant: ApiTenant, slug: string, a: number, b: number) {
    const p = await this.project(tenant, slug);
    const [va, vb] = await Promise.all([this.version(tenant, p.id, a), this.version(tenant, p.id, b)]);
    return {
      from: a,
      to: b,
      diff: diffArchitectures(architectureIrSchema.parse(va.ir), architectureIrSchema.parse(vb.ir)),
    };
  }

  // ── alternatives ─────────────────────────────────────────────────────────
  async generate(tenant: ApiTenant, user: ApiUser, slug: string, priorities: Priorities = {}) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    if (p.approvedRequirementsRevision === null)
      throw new BadRequestException({
        code: "requirements_not_approved",
        message: "Approve the requirements before generating alternatives.",
      });
    const req = await this.requirementsAt(p.id, p.approvedRequirementsRevision);
    if (!req) throw new ConflictException("The approved requirements revision no longer exists.");
    const rejected = await this.rejectedPatterns(p.id);

    let alts: GeneratedAlternative[];
    const firstVersion = await this.nextVersion(p.id);
    try {
      alts = generateAlternatives({
        requirements: req.ir,
        requirementsRevision: req.revision,
        projectId: p.id,
        firstVersion,
        priorities,
        max: 3 + rejected.size,
      });
    } catch (err) {
      if (err instanceof AlternativesBlockedError)
        throw new BadRequestException({
          code: "requirements_incomplete",
          message: err.message,
          missing: err.missing,
        });
      throw err;
    }
    const excluded = alts.filter((a) => rejected.has(a.pattern)).map((a) => a.pattern);
    alts = alts
      .filter((a) => !rejected.has(a.pattern))
      .slice(0, 3)
      .map((a, i) => ({ ...a, rank: i + 1, ir: { ...a.ir, version: firstVersion + i } }));
    if (!alts.length)
      throw new BadRequestException({
        code: "all_rejected",
        message: "Every available pattern has been rejected. Reconsider one to continue.",
      });

    // Multi-agent narrative (AI-05): up to two architects on different providers write independently (neither
    // sees the other), then a reviewer on a provider that wrote no proposal critiques all of them. Disagreements
    // are stored and shown; nothing is merged or resolved silently. IR, scores and findings stay rule-based.
    const report: Record<string, unknown> = { excludedRejected: excluded, narrative: "rules" };
    const architectProviders = this.registry.forRole("architect").slice(0, 2);
    if (architectProviders.length) {
      await this.usage.assertWithinLimit(
        tenant.organizationId,
        tenant.planKey,
        architectProviders.length + 1,
      );
      try {
        const panel = await runPanel(
          this.registry,
          "architect",
          {
            system: ARCHITECT_SYSTEM,
            messages: architectMessages(req.ir, alts),
            schema: architectNarrativeSchema,
            schemaName: "architecture_narrative",
            maxOutputTokens: 3000,
          },
          { max: 2 },
        );
        for (const r of panel.results) await this.recordRun(tenant, user, p.id, r);
        if (panel.failures.length) report.architectFailures = panel.failures;
        const primary = panel.results[0];
        if (!primary)
          throw new Error(
            panel.failures.map((f) => `${f.provider}: ${f.detail}`).join("; ") || "no architect answered",
          );
        alts = applyNarrative(alts, primary.data);
        report.narrative = "ai";
        report.architect = {
          provider: primary.provider,
          model: primary.model,
          recommendation: primary.data.recommendation,
        };
        report.architects = panel.results.map((r) => ({
          provider: r.provider,
          model: r.model,
          recommendation: r.data.recommendation,
          alternatives: r.data.alternatives.map((x) => ({
            pattern: x.pattern,
            overview: x.overview,
            confidence: x.confidence,
          })),
        }));
        const picks = [...new Set(panel.results.map((r) => r.data.recommendation.pattern))];
        if (panel.results.length < 2)
          report.panelNote =
            "Only one architect provider answered; no independent second proposal is available.";
        if (picks.length > 1) report.architectDisagreement = { patterns: picks };

        const authors = panel.results.map((r) => r.provider);
        const reviewers = this.registry.forRole("reviewer").filter((x) => !authors.includes(x.id));
        if (reviewers.length) {
          try {
            const review = await runAgent(
              this.registry,
              "reviewer",
              {
                system: REVIEWER_SYSTEM,
                messages: reviewerMessages(
                  req.ir,
                  alts,
                  panel.results.map((r) => ({ architect: r.provider, ...r.data.recommendation })),
                ),
                schema: reviewSchema,
                schemaName: "architecture_review",
                maxOutputTokens: 2000,
              },
              { exclude: authors },
            );
            await this.recordRun(tenant, user, p.id, review);
            report.review = {
              provider: review.provider,
              model: review.model,
              reviews: review.data.reviews,
              disagreements: review.data.reviews
                .filter((r) => !r.agreesWithRecommendation)
                .map((r) => r.pattern),
            };
          } catch (err) {
            report.review = { error: this.agentError(err) };
          }
        } else {
          report.review = {
            skipped: "No provider other than the architects is configured for an independent review.",
          };
        }
      } catch (err) {
        if (err instanceof HttpException) throw err;
        report.architectError = this.agentError(err); // fall back to rule-based narrative; never block the user
      }
    }

    const [set] = await this.db
      .insert(architectureAlternativeSets)
      .values({
        organizationId: tenant.organizationId,
        projectId: p.id,
        requirementsRevision: req.revision,
        priorities,
        agentReport: report,
        createdById: user.id,
      })
      .returning();
    try {
      await this.db.insert(architectureVersions).values(
        alts.map((a) => ({
          organizationId: tenant.organizationId,
          projectId: p.id,
          version: a.ir.version,
          alternativeSetId: set!.id,
          pattern: a.pattern,
          label: a.summary.name,
          status: "proposed" as const,
          source: "ai_alternative",
          requirementsRevision: req.revision,
          ir: a.ir as unknown as Record<string, unknown>,
          summary: a.summary as unknown as Record<string, unknown>,
          score: a.score as unknown as Record<string, unknown>,
          findings: a.findings,
          rank: a.rank,
          createdById: user.id,
        })),
      );
    } catch (err) {
      if (isUnique(err))
        throw new ConflictException("The architecture changed in the meantime. Reload and try again.");
      throw err;
    }
    await this.decide(tenant, p.id, user, "generate", {
      setId: set!.id,
      details: {
        requirementsRevision: req.revision,
        versions: alts.map((a) => a.ir.version),
        priorities,
        excludedRejected: excluded,
      },
    });
    await this.setStage(tenant, p.id, "ARCHITECTURE");
    return this.overview(tenant, slug);
  }

  private agentError(err: unknown) {
    if (err instanceof LlmProviderError || err instanceof LlmOutputError) return err.message;
    return (err as Error).message ?? "unknown error";
  }

  private async recordRun(tenant: ApiTenant, user: ApiUser, projectId: string, r: AgentResult<unknown>) {
    await this.db.insert(aiRuns).values({
      organizationId: tenant.organizationId,
      projectId,
      role: r.role,
      provider: r.provider,
      model: r.model,
      inputTokens: r.usage.inputTokens,
      outputTokens: r.usage.outputTokens,
      outcome: "ok",
      attempts: r.attemptsLog,
      createdById: user.id,
    });
    await this.usage.record(tenant.organizationId, user.id, r.provider, r.usage);
  }

  /** Deterministic re-ranking with user priorities (ALT-03). Updates scoring metadata, never IR. */
  async rescore(tenant: ApiTenant, user: ApiUser, slug: string, priorities: Priorities) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    const [set] = await this.db
      .select()
      .from(architectureAlternativeSets)
      .where(eq(architectureAlternativeSets.projectId, p.id))
      .orderBy(desc(architectureAlternativeSets.createdAt))
      .limit(1);
    if (!set) throw new BadRequestException("Generate alternatives first.");
    const req = await this.requirementsAt(p.id, set.requirementsRevision);
    const rows = await this.db
      .select()
      .from(architectureVersions)
      .where(
        and(
          eq(architectureVersions.alternativeSetId, set.id),
          eq(architectureVersions.source, "ai_alternative"),
        ),
      );
    const scored = rows
      .map((r) => ({ row: r, score: scorePattern(r.pattern as PatternId, req!.ir, priorities) }))
      .sort((a, b) => b.score.total - a.score.total || a.row.version - b.row.version);
    for (const [i, s] of scored.entries()) {
      await this.db
        .update(architectureVersions)
        .set({ score: s.score as unknown as Record<string, unknown>, rank: i + 1 })
        .where(eq(architectureVersions.id, s.row.id));
    }
    await this.db
      .update(architectureAlternativeSets)
      .set({ priorities })
      .where(eq(architectureAlternativeSets.id, set.id));
    await this.decide(tenant, p.id, user, "rescore", {
      setId: set.id,
      details: { priorities, order: scored.map((s) => s.row.pattern) },
    });
    return this.overview(tenant, slug);
  }

  /** select | reject | reconsider an alternative (ALT-04, IR-03). */
  async decideAlternative(
    tenant: ApiTenant,
    user: ApiUser,
    slug: string,
    v: number,
    action: "select" | "reject" | "reconsider",
    rationale: string,
  ) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    const row = await this.version(tenant, p.id, v);
    if (row.source !== "ai_alternative")
      throw new BadRequestException("Only generated alternatives can be selected or rejected.");
    if (action === "select") {
      if (row.status === "rejected")
        throw new BadRequestException("Reconsider this alternative before selecting it.");
      if (row.alternativeSetId) {
        await this.db
          .update(architectureVersions)
          .set({ status: "proposed" })
          .where(
            and(
              eq(architectureVersions.alternativeSetId, row.alternativeSetId),
              eq(architectureVersions.status, "selected"),
            ),
          );
        await this.db
          .update(architectureAlternativeSets)
          .set({ status: "decided" })
          .where(eq(architectureAlternativeSets.id, row.alternativeSetId));
      }
      await this.db
        .update(architectureVersions)
        .set({ status: "selected" })
        .where(eq(architectureVersions.id, row.id));
      await this.setStage(tenant, p.id, "DESIGN");
    } else if (action === "reject") {
      if (!rationale.trim())
        throw new BadRequestException({
          code: "validation",
          message: "Say why you reject this alternative; Atlas keeps it out of future proposals.",
        });
      await this.db
        .update(architectureVersions)
        .set({ status: "rejected" })
        .where(eq(architectureVersions.id, row.id));
    } else {
      if (row.status !== "rejected")
        throw new BadRequestException("Only a rejected alternative can be reconsidered.");
      await this.db
        .update(architectureVersions)
        .set({ status: "proposed" })
        .where(eq(architectureVersions.id, row.id));
    }
    await this.decide(tenant, p.id, user, action, {
      version: v,
      setId: row.alternativeSetId ?? undefined,
      rationale,
      details: { pattern: row.pattern },
    });
    return this.overview(tenant, slug);
  }

  /**
   * Which version is approved and whether that approval is stale (VIS: "stale approvals are clearly identified"):
   * newer requirements than the version was built from, or a newer unapproved version of the design.
   */
  private async approvalWithValidation(
    tenant: ApiTenant,
    projectId: string,
    versions: { version: number; status: string; requirementsRevision: number }[],
    latestRequirementsRevision: number,
  ) {
    const state = this.approvalState(versions, latestRequirementsRevision);
    if (!state) return state;
    const row = await this.version(tenant, projectId, state.version);
    const v = validateArchitecture(
      architectureIrSchema.parse(row.ir),
      await this.validationOptions(tenant, projectId),
    );
    const blocking = v.findings.filter((f) => f.blocking);
    if (blocking.length) {
      state.reasons.push(
        `Validation now reports ${blocking.length} blocking finding${blocking.length === 1 ? "" : "s"} for v${state.version} (${[...new Set(blocking.map((f) => f.ruleId))].join(", ")}).`,
      );
      state.stale = true;
    }
    return state;
  }

  private approvalState(
    versions: { version: number; status: string; requirementsRevision: number }[],
    latestRequirementsRevision: number,
  ) {
    const approved = versions.find((v) => v.status === "approved");
    if (!approved) return null;
    const reasons: string[] = [];
    if (approved.requirementsRevision > 0 && latestRequirementsRevision > approved.requirementsRevision)
      reasons.push(
        `Requirements changed after approval (revision ${approved.requirementsRevision} → ${latestRequirementsRevision}).`,
      );
    const newer = versions.filter((v) => v.version > approved.version && v.status === "draft");
    if (newer.length)
      reasons.push(
        `v${newer[0]!.version} has changes that are not approved; the approval still applies to v${approved.version}.`,
      );
    return { version: approved.version, stale: reasons.length > 0, reasons };
  }

  private async insertVersion(
    tenant: ApiTenant,
    user: ApiUser,
    projectId: string,
    row: {
      version: number;
      parentVersion: number | null;
      alternativeSetId: string | null;
      pattern: string | null;
      label: string;
      source: string;
      requirementsRevision: number;
      ir: ArchitectureIR;
      summary: Record<string, unknown>;
      score: Record<string, unknown>;
    },
  ) {
    const validation = validateArchitecture(row.ir, await this.validationOptions(tenant, projectId));
    try {
      await this.db.insert(architectureVersions).values({
        organizationId: tenant.organizationId,
        projectId,
        version: row.version,
        parentVersion: row.parentVersion,
        alternativeSetId: row.alternativeSetId,
        pattern: row.pattern,
        label: row.label,
        status: "draft",
        source: row.source,
        requirementsRevision: row.requirementsRevision,
        ir: row.ir as unknown as Record<string, unknown>,
        summary: row.summary,
        score: row.score,
        findings: validation.findings,
        createdById: user.id,
      });
    } catch (err) {
      if (isUnique(err))
        throw new ConflictException("The architecture changed in the meantime. Reload and try again.");
      throw err;
    }
    return validation;
  }

  /** Restores an earlier version by copying it into a new draft version; history is never rewritten (VIS-04). */
  async restore(tenant: ApiTenant, user: ApiUser, slug: string, v: number, rationale: string) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    const from = await this.version(tenant, p.id, v);
    if (from.status === "rejected")
      throw new BadRequestException("Reconsider this alternative before restoring it.");
    const next = await this.nextVersion(p.id);
    const ir = { ...architectureIrSchema.parse(from.ir), version: next };
    const validation = await this.insertVersion(tenant, user, p.id, {
      version: next,
      parentVersion: v,
      alternativeSetId: from.alternativeSetId,
      pattern: from.pattern,
      label: from.label,
      source: "restore",
      requirementsRevision: from.requirementsRevision,
      ir,
      summary: from.summary,
      score: from.score,
    });
    await this.decide(tenant, p.id, user, "restore", {
      version: next,
      rationale,
      details: { parentVersion: v, restoredFrom: v },
    });
    return { version: next, findings: validation.findings, generatable: validation.generatable };
  }

  /** Combines whole layers of two versions (ALT-04); incompatible combinations are refused with reasons. */
  async combine(
    tenant: ApiTenant,
    user: ApiUser,
    slug: string,
    body: { base: number; donor: number; take: Layer[]; rationale: string },
  ) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    if (body.base === body.donor)
      throw new BadRequestException({
        code: "invalid_combination",
        message: "Choose two different versions.",
        reasons: [],
      });
    const [base, donor] = await Promise.all([
      this.version(tenant, p.id, body.base),
      this.version(tenant, p.id, body.donor),
    ]);
    const rejected = [base, donor].filter((x) => x.status === "rejected");
    if (rejected.length)
      throw new BadRequestException({
        code: "invalid_combination",
        message: `Reconsider v${rejected[0]!.version} before combining it.`,
        reasons: [],
      });
    const next = await this.nextVersion(p.id);
    let ir: ArchitectureIR;
    try {
      ir = combineArchitectures({
        base: architectureIrSchema.parse(base.ir),
        baseLabel: `v${base.version} (${base.label})`,
        donor: architectureIrSchema.parse(donor.ir),
        donorLabel: `v${donor.version} (${donor.label})`,
        take: body.take,
        version: next,
        userId: user.id,
        at: new Date(),
      });
    } catch (err) {
      if (err instanceof CombineError)
        throw new BadRequestException({
          code: "invalid_combination",
          message: err.message,
          reasons: err.reasons,
        });
      throw err;
    }
    const label = `${base.label} + ${body.take.join(", ")} from v${donor.version}`.slice(0, 200);
    const validation = await this.insertVersion(tenant, user, p.id, {
      version: next,
      parentVersion: base.version,
      alternativeSetId: base.alternativeSetId,
      pattern: null,
      label,
      source: "combined",
      requirementsRevision: base.requirementsRevision,
      ir,
      summary: {
        ...(base.summary as Record<string, unknown>),
        name: label,
        cost: costProfile(ir),
        costAssumptions: costProfile(ir).drivers,
      },
      score: {},
    });
    await this.decide(tenant, p.id, user, "combine", {
      version: next,
      rationale: body.rationale,
      details: { parentVersion: base.version, donorVersion: donor.version, layers: body.take },
    });
    if (p.stage === "ARCHITECTURE") await this.setStage(tenant, p.id, "DESIGN");
    return { version: next, findings: validation.findings, generatable: validation.generatable };
  }

  /** draw.io import (VIS-05): a new draft version whose every mapped item needs review before approval. */
  async importDrawio(
    tenant: ApiTenant,
    user: ApiUser,
    slug: string,
    body: { fileName: string; xml: string },
  ) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    const next = await this.nextVersion(p.id);
    let result: ReturnType<typeof importDrawio>;
    try {
      result = importDrawio({
        xml: body.xml,
        fileName: body.fileName,
        projectId: p.id,
        version: next,
        requirementsRevision: p.approvedRequirementsRevision ?? 0,
        userId: user.id,
        inflateRaw: (b) => inflateRawSync(b, { maxOutputLength: 5_000_000 }).toString("utf8"),
      });
    } catch (err) {
      if (err instanceof DrawioImportError)
        throw new BadRequestException({ code: "import_failed", message: err.message });
      throw err;
    }
    const label = `Imported: ${result.summary.diagramName ?? body.fileName}`.slice(0, 200);
    const validation = await this.insertVersion(tenant, user, p.id, {
      version: next,
      parentVersion: null,
      alternativeSetId: null,
      pattern: null,
      label,
      source: "import",
      requirementsRevision: p.approvedRequirementsRevision ?? 0,
      ir: result.ir,
      summary: { name: label, import: result.summary, cost: costProfile(result.ir) },
      score: {},
    });
    await this.decide(tenant, p.id, user, "import", {
      version: next,
      details: {
        fileName: body.fileName,
        recognized: result.summary.recognized.length,
        relationships: result.summary.relationships.length,
        unmapped: result.summary.unmapped.length,
        warnings: result.summary.warnings.length,
      },
    });
    if (p.stage === "REQUIREMENTS" || p.stage === "ARCHITECTURE") await this.setStage(tenant, p.id, "DESIGN");
    return {
      version: next,
      summary: result.summary,
      findings: validation.findings,
      generatable: validation.generatable,
    };
  }

  /** Applies typed edits to a version and stores the result as a new draft version (IR-02, VIS-03). */
  async edit(
    tenant: ApiTenant,
    user: ApiUser,
    slug: string,
    v: number,
    edits: ArchitectureEdit[],
    rationale = "",
  ) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    const base = await this.version(tenant, p.id, v);
    if (base.status === "rejected")
      throw new BadRequestException("Reconsider this alternative before editing it.");
    const next = await this.nextVersion(p.id);
    let result;
    try {
      result = applyArchitectureEdits(architectureIrSchema.parse(base.ir), edits, {
        userId: user.id,
        at: new Date(),
        version: next,
        validation: await this.validationOptions(tenant, p.id),
      });
    } catch (err) {
      if (err instanceof ArchitectureEditError)
        throw new BadRequestException({ code: "invalid_edit", message: err.message });
      throw err;
    }
    const validation = validateArchitecture(result.ir, await this.validationOptions(tenant, p.id));
    try {
      await this.db.insert(architectureVersions).values({
        organizationId: tenant.organizationId,
        projectId: p.id,
        version: next,
        parentVersion: v,
        alternativeSetId: base.alternativeSetId,
        pattern: base.pattern,
        label: base.label,
        status: "draft",
        source: "user_edit",
        requirementsRevision: base.requirementsRevision,
        ir: result.ir as unknown as Record<string, unknown>,
        summary: base.summary,
        score: base.score,
        findings: validation.findings,
        createdById: user.id,
      });
    } catch (err) {
      if (isUnique(err))
        throw new ConflictException("The architecture changed in the meantime. Reload and try again.");
      throw err;
    }
    await this.decide(
      tenant,
      p.id,
      user,
      edits.some((e) => e.op === "override_finding" || e.op === "revoke_override")
        ? "override"
        : result.approved.length &&
            edits.every((e) => e.op === "approve_all_proposed" || e.op === "approve_property")
          ? "approve_values"
          : "edit",
      {
        version: next,
        rationale,
        details: {
          parentVersion: v,
          operations: edits.map((e) => e.op),
          approved: result.approved,
          // Audit trail for overrides: which finding, which rule version, and the stated reason.
          overrides: edits.flatMap((e) =>
            e.op === "override_finding"
              ? [{ action: "override", findingId: e.findingId, reason: e.reason }]
              : e.op === "revoke_override"
                ? [{ action: "revoke", findingId: e.findingId }]
                : [],
          ),
        },
      },
    );
    if (p.stage === "ARCHITECTURE") await this.setStage(tenant, p.id, "DESIGN");
    return { version: next, findings: validation.findings, generatable: validation.generatable };
  }

  /** Approves a version for generation: only when no blocking finding remains (TF-01 precondition). */
  async approve(tenant: ApiTenant, user: ApiUser, slug: string, v: number, rationale: string) {
    const p = await this.project(tenant, slug);
    this.writable(p);
    const row = await this.version(tenant, p.id, v);
    if (row.status === "rejected")
      throw new BadRequestException("A rejected alternative cannot be approved.");
    const validation = validateArchitecture(
      architectureIrSchema.parse(row.ir),
      await this.validationOptions(tenant, p.id),
    );
    if (!validation.generatable) {
      throw new BadRequestException({
        code: "blocking_findings",
        message: `Resolve ${validation.findings.filter((f) => f.blocking).length} blocking findings before approving.`,
        findings: validation.findings.filter((f) => f.blocking),
      });
    }
    await this.db
      .update(architectureVersions)
      .set({ status: "superseded" })
      .where(and(eq(architectureVersions.projectId, p.id), eq(architectureVersions.status, "approved")));
    await this.db
      .update(architectureVersions)
      .set({ status: "approved" })
      .where(eq(architectureVersions.id, row.id));
    await this.decide(tenant, p.id, user, "approve", { version: v, rationale });
    // Approval completes architecture validation (M5). GENERATION is reserved for when Terraform has actually
    // been generated (M6); writing it here would show an unbuilt stage as the project's current stage.
    await this.setStage(tenant, p.id, "VALIDATION");
    return this.overview(tenant, slug);
  }

  // ── decision log ─────────────────────────────────────────────────────────
  async decisions(tenant: ApiTenant, slug: string) {
    const p = await this.project(tenant, slug);
    const rows = await this.db
      .select({
        id: architectureDecisions.id,
        kind: architectureDecisions.kind,
        version: architectureDecisions.version,
        rationale: architectureDecisions.rationale,
        details: architectureDecisions.details,
        createdAt: architectureDecisions.createdAt,
        actorName: users.name,
      })
      .from(architectureDecisions)
      .leftJoin(users, eq(users.id, architectureDecisions.actorUserId))
      .where(
        and(
          eq(architectureDecisions.organizationId, tenant.organizationId),
          eq(architectureDecisions.projectId, p.id),
        ),
      )
      .orderBy(desc(architectureDecisions.createdAt))
      .limit(200);
    const comments = rows.length
      ? await this.db
          .select({
            id: decisionComments.id,
            decisionId: decisionComments.decisionId,
            body: decisionComments.body,
            createdAt: decisionComments.createdAt,
            authorName: users.name,
          })
          .from(decisionComments)
          .leftJoin(users, eq(users.id, decisionComments.authorUserId))
          .where(
            and(
              eq(decisionComments.projectId, p.id),
              inArray(
                decisionComments.decisionId,
                rows.map((r) => r.id),
              ),
            ),
          )
          .orderBy(asc(decisionComments.createdAt))
      : [];
    return {
      decisions: rows.map((r) => ({ ...r, comments: comments.filter((c) => c.decisionId === r.id) })),
    };
  }

  async comment(tenant: ApiTenant, user: ApiUser, slug: string, decisionId: string, body: string) {
    const p = await this.project(tenant, slug);
    const [d] = await this.db
      .select({ id: architectureDecisions.id })
      .from(architectureDecisions)
      .where(
        and(
          eq(architectureDecisions.id, decisionId),
          eq(architectureDecisions.projectId, p.id),
          eq(architectureDecisions.organizationId, tenant.organizationId),
        ),
      )
      .limit(1);
    if (!d) throw new NotFoundException("Decision not found");
    const [c] = await this.db
      .insert(decisionComments)
      .values({
        organizationId: tenant.organizationId,
        projectId: p.id,
        decisionId,
        body,
        authorUserId: user.id,
      })
      .returning();
    return { comment: c };
  }

  /** Raised by callers that need an approved version (Terraform). */
  async approvedVersion(tenant: ApiTenant, projectId: string): Promise<VersionRow> {
    const [row] = await this.db
      .select()
      .from(architectureVersions)
      .where(
        and(
          eq(architectureVersions.organizationId, tenant.organizationId),
          eq(architectureVersions.projectId, projectId),
          eq(architectureVersions.status, "approved"),
        ),
      )
      .limit(1);
    if (!row)
      throw new HttpException(
        { code: "no_approved_architecture", message: "Approve an architecture version first." },
        HttpStatus.CONFLICT,
      );
    return row;
  }
}
