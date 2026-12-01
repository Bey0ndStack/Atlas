import { z } from "zod";
import type { Provenance, Tracked } from "../ir/provenance";
import {
  CRITICAL_REQUIREMENTS,
  findMissingRequirements,
  REQUIREMENTS_IR_VERSION,
  requirementsIrSchema,
  type RequirementsIR,
} from "../ir/requirements-ir";
import { fieldFor, REQUIREMENT_FIELDS, REQUIREMENT_PATHS } from "./fields";

/** A fresh Requirements IR where everything is explicitly unknown (revision 0). */
export function emptyRequirements(projectId: string): RequirementsIR {
  const unknown = (): Tracked<never> => ({
    provenance: { state: "unknown", source: { kind: "system" }, evidence: [], revision: 0 },
  });
  const ir: Record<string, unknown> = {
    schemaVersion: REQUIREMENTS_IR_VERSION,
    projectId,
    revision: 0,
    constraints: [],
    openQuestions: [],
  };
  for (const f of REQUIREMENT_FIELDS) {
    const [section, key] = f.path.split(".") as [string, string];
    ((ir[section] ??= {}) as Record<string, unknown>)[key] = unknown();
  }
  return requirementsIrSchema.parse(ir);
}

export function getTracked(ir: RequirementsIR, path: string): Tracked<unknown> | undefined {
  const [section, key] = path.split(".") as [string, string];
  return (ir as unknown as Record<string, Record<string, Tracked<unknown>>>)[section]?.[key];
}

function setTracked(ir: RequirementsIR, path: string, value: Tracked<unknown>): RequirementsIR {
  const [section, key] = path.split(".") as [string, string];
  const copy = structuredClone(ir) as unknown as Record<string, Record<string, unknown>>;
  copy[section] = { ...copy[section], [key]: value };
  return copy as unknown as RequirementsIR;
}

/** States the AI must never overwrite: they are the user's decisions. */
const USER_DECIDED = new Set(["specified", "approved", "rejected"]);

/** What the analyst agent returns (validated before anything is applied). */
export const analystOutputSchema = z.object({
  reply: z.string().min(1).max(2000),
  updates: z
    .array(
      z.object({
        path: z.enum(REQUIREMENT_PATHS),
        value: z.unknown(),
        basis: z.enum(["user_stated", "inferred"]),
        /** For user_stated: the user's exact words that state this fact. */
        quote: z.string().max(300).optional(),
        /** For inferred: why the agent believes this. */
        rationale: z.string().max(500).optional(),
      }),
    )
    .max(30),
  questions: z
    .array(z.object({ path: z.enum(REQUIREMENT_PATHS), question: z.string().min(5).max(300) }))
    .max(5),
});
export type AnalystOutput = z.infer<typeof analystOutputSchema>;

export type AppliedChange = { path: string; from: string; to: string; value: unknown };
export type SkippedChange = {
  path: string;
  reason: "user_decided" | "unverified_quote" | "missing_rationale" | "invalid_value" | "unchanged";
};

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Applies analyst updates deterministically (ADR-0006, ADR-0013):
 * - `user_stated` becomes `specified` only if its quote appears verbatim in what the user actually wrote;
 *   otherwise it is downgraded to `inferred` (if it has a rationale) or skipped.
 * - `inferred` requires a rationale.
 * - values the user set, approved or rejected are never overwritten by the AI.
 * - every change must keep the whole document schema-valid; invalid values are skipped.
 */
export function applyAnalystUpdates(
  ir: RequirementsIR,
  updates: AnalystOutput["updates"],
  userMessages: { id: string; content: string }[],
  revision: number,
): { ir: RequirementsIR; applied: AppliedChange[]; skipped: SkippedChange[] } {
  let next = structuredClone(ir);
  const applied: AppliedChange[] = [];
  const skipped: SkippedChange[] = [];
  for (const u of updates) {
    const current = getTracked(next, u.path);
    if (current && USER_DECIDED.has(current.provenance.state)) {
      skipped.push({ path: u.path, reason: "user_decided" });
      continue;
    }
    let provenance: Provenance | undefined;
    if (u.basis === "user_stated" && u.quote) {
      const source = userMessages.find((m) => norm(m.content).includes(norm(u.quote!)));
      if (source)
        provenance = { state: "specified", source: { kind: "user", ref: source.id }, evidence: [], revision };
    }
    if (!provenance) {
      if (!u.rationale?.trim()) {
        skipped.push({
          path: u.path,
          reason: u.basis === "user_stated" ? "unverified_quote" : "missing_rationale",
        });
        continue;
      }
      provenance = {
        state: "inferred",
        source: { kind: "ai" },
        rationale: u.rationale.trim(),
        evidence: [],
        revision,
      };
    }
    if (
      current &&
      current.provenance.state === provenance.state &&
      JSON.stringify(current.value) === JSON.stringify(u.value)
    ) {
      skipped.push({ path: u.path, reason: "unchanged" });
      continue;
    }
    const candidate = setTracked(next, u.path, { value: u.value, provenance });
    if (!requirementsIrSchema.safeParse(candidate).success) {
      skipped.push({ path: u.path, reason: "invalid_value" });
      continue;
    }
    applied.push({
      path: u.path,
      from: current?.provenance.state ?? "unknown",
      to: provenance.state,
      value: u.value,
    });
    next = candidate;
  }
  return { ir: { ...next, revision }, applied, skipped };
}

export const userDecisionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("set"), path: z.enum(REQUIREMENT_PATHS), value: z.unknown() }),
  z.object({ action: z.literal("approve"), path: z.enum(REQUIREMENT_PATHS) }),
  z.object({ action: z.literal("reject"), path: z.enum(REQUIREMENT_PATHS) }),
  z.object({ action: z.literal("clear"), path: z.enum(REQUIREMENT_PATHS) }),
]);
export type UserDecision = z.infer<typeof userDecisionSchema>;

export class DecisionError extends Error {}

/** Applies an explicit user decision. Always produces a schema-valid document or throws DecisionError. */
export function applyUserDecision(
  ir: RequirementsIR,
  d: UserDecision,
  userId: string,
  at: Date,
  revision: number,
): RequirementsIR {
  const current = getTracked(ir, d.path);
  const decided = { decidedBy: userId, decidedAt: at.toISOString() };
  let value: Tracked<unknown>;
  switch (d.action) {
    case "set":
      value = {
        value: d.value,
        provenance: { state: "specified", source: { kind: "user", ref: userId }, evidence: [], revision },
      };
      break;
    case "approve":
    case "reject":
      if (!current || current.value === undefined)
        throw new DecisionError("There is no value to approve or reject yet.");
      value = {
        value: current.value,
        provenance: {
          ...current.provenance,
          state: d.action === "approve" ? "approved" : "rejected",
          ...decided,
          revision,
        },
      };
      break;
    case "clear":
      value = {
        provenance: { state: "unknown", source: { kind: "user", ref: userId }, evidence: [], revision },
      };
      break;
  }
  const next = { ...setTracked(ir, d.path, value), revision };
  const parsed = requirementsIrSchema.safeParse(next);
  if (!parsed.success) {
    const field = fieldFor(d.path);
    throw new DecisionError(`That value is not valid for ${field?.label ?? d.path}.`);
  }
  return parsed.data;
}

/**
 * Clarification (AI-07): at most 3 open questions, only for critical requirements that are still unknown or
 * rejected, in design-impact order. The agent's wording is used when it asked about that field; otherwise a
 * deterministic default question, so clarification never depends on the model remembering to ask.
 */
export function buildOpenQuestions(
  ir: RequirementsIR,
  agentQuestions: AnalystOutput["questions"] = [],
): RequirementsIR["openQuestions"] {
  const missing = findMissingRequirements(ir).slice(0, 3);
  return missing.map((m, i) => {
    const asked = agentQuestions.find((q) => q.path === m.path);
    const fallback = CRITICAL_REQUIREMENTS.find((c) => c.path === m.path)!.question;
    return {
      id: `q${ir.revision}-${i + 1}`,
      field: m.path,
      question: asked?.question ?? fallback,
      priority: "critical" as const,
      status: "open" as const,
    };
  });
}

/** Share of critical requirements the user has specified or approved (drives the stage progress). */
export function requirementsProgress(ir: RequirementsIR): number {
  const resolved = CRITICAL_REQUIREMENTS.filter((c) => {
    const s = getTracked(ir, c.path)?.provenance.state;
    return s === "specified" || s === "approved";
  }).length;
  return Math.round((resolved / CRITICAL_REQUIREMENTS.length) * 100);
}
