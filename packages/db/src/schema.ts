// Atlas by BeyondStack — relational data model (see docs/DATA_MODEL.md).
// Every tenant-owned row carries organization_id and is only reachable through the
// tenant-scoped repositories in src/server/**. UI code never queries tables directly.
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();
const updatedAt = () =>
  ts("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

export const userStatus = pgEnum("user_status", ["ACTIVE", "SUSPENDED"]);
export const tokenPurpose = pgEnum("token_purpose", ["EMAIL_VERIFICATION", "PASSWORD_RESET"]);
export const organizationKind = pgEnum("organization_kind", ["PERSONAL", "TEAM"]);
export const membershipRole = pgEnum("membership_role", ["OWNER", "ADMIN", "MEMBER", "VIEWER"]);
export const cloudProvider = pgEnum("cloud_provider", ["AWS"]);
/** Lifecycle stage of a project (docs/PRD.md §4). Only REQUIREMENTS is reachable in v0.1. */
export const projectStage = pgEnum("project_stage", [
  "REQUIREMENTS",
  "ARCHITECTURE",
  "DESIGN",
  "VALIDATION",
  "GENERATION",
  "REVIEW",
]);

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** Always stored lower-cased and trimmed. */
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash"),
  emailVerifiedAt: ts("email_verified_at"),
  status: userStatus("status").notNull().default("ACTIVE"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Server-side session. The cookie holds a random token; only its SHA-256 hash is stored. */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

/** Single-use tokens for email verification and password reset. Only hashes are stored. */
export const verificationTokens = pgTable(
  "verification_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: tokenPurpose("purpose").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [index("verification_tokens_user_purpose_idx").on(t.userId, t.purpose)],
);

/** OAuth-ready: linked external identities. No provider is wired up in v0.1 (ADR-0004). */
export const oauthAccounts = pgTable(
  "oauth_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerAccountId: text("provider_account_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("oauth_accounts_provider_uq").on(t.provider, t.providerAccountId),
    index("oauth_accounts_user_idx").on(t.userId),
  ],
);

/** Tenant boundary. Every user gets a PERSONAL organization (their personal workspace) at sign-up. */
export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  kind: organizationKind("kind").notNull().default("PERSONAL"),
  /** Key into src/server/billing/plans.ts. No payment integration exists yet. */
  planKey: text("plan_key").notNull().default("community"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    role: membershipRole("role").notNull().default("MEMBER"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("memberships_user_org_uq").on(t.userId, t.organizationId),
    index("memberships_org_idx").on(t.organizationId),
  ],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    description: text("description").notNull().default(""),
    cloudProvider: cloudProvider("cloud_provider").notNull().default("AWS"),
    stage: projectStage("stage").notNull().default("REQUIREMENTS"),
    /** Demo rows created by the seed script are always labeled in the UI. */
    isDemo: boolean("is_demo").notNull().default(false),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    archivedAt: ts("archived_at"),
    /** Requirements revision the user approved as the basis for architecture work (M3). */
    approvedRequirementsRevision: integer("approved_requirements_revision"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("projects_org_slug_uq").on(t.organizationId, t.slug),
    index("projects_org_archived_idx").on(t.organizationId, t.archivedAt),
  ],
);

/** Append-only audit / project history foundation. */
export const activityEvents = pgTable(
  "activity_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    index("activity_org_created_idx").on(t.organizationId, t.createdAt),
    index("activity_project_created_idx").on(t.projectId, t.createdAt),
  ],
);

/** Metered usage (projects created now; AI tokens from Milestone 2). Entitlements read from here. */
export const usageEvents = pgTable(
  "usage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    metric: text("metric").notNull(),
    quantity: integer("quantity").notNull().default(1),
    createdAt: createdAt(),
  },
  (t) => [index("usage_org_metric_created_idx").on(t.organizationId, t.metric, t.createdAt)],
);

/** Development-only mail transport (MAIL_TRANSPORT=outbox). Refused in production by env validation. */
export const devMailMessages = pgTable(
  "dev_mail_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    to: text("to").notNull(),
    subject: text("subject").notNull(),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("dev_mail_to_created_idx").on(t.to, t.createdAt)],
);

/** M2: conversation with the analyst agent, per project (AI-08). */
export const messageRole = pgEnum("message_role", ["user", "assistant"]);

export const requirementsMessages = pgTable(
  "requirements_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    role: messageRole("role").notNull(),
    content: text("content").notNull(),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    /** For assistant messages: provider/model/attempts, applied and skipped changes, questions. */
    meta: jsonb("meta")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [index("req_messages_project_created_idx").on(t.projectId, t.createdAt)],
);

/** M2: immutable Requirements IR revisions (IR-02). The latest revision is the current state. */
export const requirementsRevisions = pgTable(
  "requirements_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    /** Validated `atlas.requirements/v0` document. */
    ir: jsonb("ir").$type<Record<string, unknown>>().notNull(),
    /** What produced it: ai_extraction | user_decision. */
    source: text("source").notNull(),
    /** Applied/skipped changes, for the decision log. */
    changes: jsonb("changes")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("req_revisions_project_revision_uq").on(t.projectId, t.revision)],
);

/** Audit of every agent run: which provider/model ran, tokens, outcome, fallbacks (AI-04, AI-05). */
export const aiRuns = pgTable(
  "ai_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => projects.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    provider: text("provider"),
    model: text("model"),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    outcome: text("outcome").notNull(),
    attempts: jsonb("attempts")
      .$type<unknown[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("ai_runs_org_created_idx").on(t.organizationId, t.createdAt)],
);

/** M3: one comparison of alternatives generated from a requirements revision. */
export const alternativeSetStatus = pgEnum("alternative_set_status", ["open", "decided"]);
export const architectureAlternativeSets = pgTable(
  "architecture_alternative_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    requirementsRevision: integer("requirements_revision").notNull(),
    priorities: jsonb("priorities")
      .$type<Record<string, number>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    status: alternativeSetStatus("status").notNull().default("open"),
    /** Agent outputs: narrative source/provider, independent review, disagreements. */
    agentReport: jsonb("agent_report")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("alt_sets_project_created_idx").on(t.projectId, t.createdAt)],
);

/** M3: immutable Architecture IR versions (IR-02). Status changes are recorded as decisions. */
export const architectureVersionStatus = pgEnum("architecture_version_status", [
  "proposed",
  "selected",
  "rejected",
  "draft",
  "approved",
  "superseded",
]);
export const architectureVersions = pgTable(
  "architecture_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    alternativeSetId: uuid("alternative_set_id").references(() => architectureAlternativeSets.id, {
      onDelete: "set null",
    }),
    parentVersion: integer("parent_version"),
    pattern: text("pattern"),
    label: text("label").notNull(),
    status: architectureVersionStatus("status").notNull(),
    /** ai_alternative | user_edit | approval */
    source: text("source").notNull(),
    requirementsRevision: integer("requirements_revision").notNull(),
    /** Validated `atlas.architecture/v0` document. Never mutated after insert. */
    ir: jsonb("ir").$type<Record<string, unknown>>().notNull(),
    summary: jsonb("summary")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    score: jsonb("score")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    findings: jsonb("findings")
      .$type<unknown[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    rank: integer("rank"),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("arch_versions_project_version_uq").on(t.projectId, t.version),
    index("arch_versions_set_idx").on(t.alternativeSetId),
  ],
);

/** M3: decision log (IR-04). Append-only. */
export const architectureDecisions = pgTable(
  "architecture_decisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** approve_requirements | generate | select | reject | reconsider | edit | approve_values | approve | rescore */
    kind: text("kind").notNull(),
    version: integer("version"),
    alternativeSetId: uuid("alternative_set_id").references(() => architectureAlternativeSets.id, {
      onDelete: "set null",
    }),
    rationale: text("rationale").notNull().default(""),
    details: jsonb("details")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("arch_decisions_project_created_idx").on(t.projectId, t.createdAt)],
);

/** Comments on decisions (TEAM-03). */
export const decisionComments = pgTable(
  "decision_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    decisionId: uuid("decision_id")
      .notNull()
      .references(() => architectureDecisions.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    authorUserId: uuid("author_user_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("decision_comments_decision_idx").on(t.decisionId, t.createdAt)],
);

export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(memberships),
  sessions: many(sessions),
}));
export const organizationsRelations = relations(organizations, ({ many }) => ({
  memberships: many(memberships),
  projects: many(projects),
}));
export const membershipsRelations = relations(memberships, ({ one }) => ({
  user: one(users, { fields: [memberships.userId], references: [users.id] }),
  organization: one(organizations, { fields: [memberships.organizationId], references: [organizations.id] }),
}));
export const projectsRelations = relations(projects, ({ one, many }) => ({
  organization: one(organizations, { fields: [projects.organizationId], references: [organizations.id] }),
  activity: many(activityEvents),
}));

export type User = typeof users.$inferSelect;
export type Organization = typeof organizations.$inferSelect;
export type Membership = typeof memberships.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type ActivityEvent = typeof activityEvents.$inferSelect;
export type MembershipRoleValue = (typeof membershipRole.enumValues)[number];
export type ProjectStageValue = (typeof projectStage.enumValues)[number];

// ── M5: rule registry settings and knowledge base (ADR-0015, ADR-0016) ────────

/** Per-organization rule enablement (VAL-04). Only rules the registry marks `canDisable` may be disabled. */
export const ruleSettings = pgTable(
  "rule_settings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    ruleId: text("rule_id").notNull(),
    enabled: boolean("enabled").notNull(),
    reason: text("reason").notNull().default(""),
    updatedById: uuid("updated_by_id").references(() => users.id, { onDelete: "set null" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("rule_settings_org_rule_uq").on(t.organizationId, t.ruleId)],
);

export const knowledgeSourceStatus = pgEnum("knowledge_source_status", [
  "pending",
  "ingesting",
  "ready",
  "failed",
]);

/**
 * A knowledge source is one document (URL or uploaded text). organization_id NULL = platform library shared by
 * every workspace (curated by operators, read-only to users); otherwise private to that organization.
 */
export const knowledgeSources = pgTable(
  "knowledge_sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    publisher: text("publisher").notNull(),
    /** aws_docs | well_architected | aws_architecture | terraform_docs | provider_docs | provider_schema | org_private */
    kind: text("kind").notNull(),
    docType: text("doc_type").notNull().default("guide"),
    /** Stable identifier of the document within its publisher (e.g. "aws_db_instance"). */
    documentId: text("document_id").notNull(),
    url: text("url"),
    license: text("license").notNull().default(""),
    version: text("version"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    /** For uploaded documents: the text itself (bounded). URL sources are fetched by the worker. */
    inlineContent: text("inline_content"),
    status: knowledgeSourceStatus("status").notNull().default("pending"),
    contentHash: text("content_hash"),
    chunkCount: integer("chunk_count").notNull().default(0),
    embeddingModel: text("embedding_model"),
    lastError: text("last_error"),
    lastIngestedAt: timestamp("last_ingested_at", { withTimezone: true }),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("knowledge_sources_org_idx").on(t.organizationId),
    uniqueIndex("knowledge_sources_scope_doc_uq").on(
      sql`coalesce(${t.organizationId}::text, 'platform')`,
      t.documentId,
    ),
  ],
);

export const KNOWLEDGE_EMBEDDING_DIMENSIONS = 512;

/** Retrievable passages with embeddings (pgvector). organization_id is copied from the source for filtering. */
export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => knowledgeSources.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    ordinal: integer("ordinal").notNull(),
    /** Heading path, e.g. "aws_db_instance › Argument Reference". */
    heading: text("heading").notNull().default(""),
    anchor: text("anchor").notNull().default(""),
    content: text("content").notNull(),
    contentHash: text("content_hash").notNull(),
    embedding: vector("embedding", { dimensions: KNOWLEDGE_EMBEDDING_DIMENSIONS }).notNull(),
    embeddingModel: text("embedding_model").notNull(),
    /** e.g. ["possible_prompt_injection"]: shown to users; the text is still treated as data. */
    flags: jsonb("flags")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    createdAt: createdAt(),
  },
  (t) => [
    index("knowledge_chunks_source_idx").on(t.sourceId, t.ordinal),
    index("knowledge_chunks_org_idx").on(t.organizationId),
    index("knowledge_chunks_embedding_hnsw").using("hnsw", t.embedding.op("vector_cosine_ops")),
  ],
);

export const ingestionJobStatus = pgEnum("ingestion_job_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
]);

/** Durable, retryable ingestion jobs (claimed with FOR UPDATE SKIP LOCKED; ADR-0016). */
export const ingestionJobs = pgTable(
  "ingestion_jobs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceId: uuid("source_id")
      .notNull()
      .references(() => knowledgeSources.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
    status: ingestionJobStatus("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** Last stage reached: fetch | extract | chunk | embed | store. */
    stage: text("stage"),
    error: text("error"),
    stats: jsonb("stats")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    createdById: uuid("created_by_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("ingestion_jobs_claim_idx").on(t.status, t.runAfter),
    index("ingestion_jobs_source_idx").on(t.sourceId, t.createdAt),
  ],
);
