import type { z } from "zod";
import type { AgentRole } from "./config";
import type { ProviderRegistry } from "./registry";
import { generateStructured } from "./structured";
import {
  LlmAbortedError,
  LlmOutputError,
  LlmProviderError,
  type ProviderId,
  type StructuredRequest,
  type StructuredResult,
} from "./types";

export class NoProviderError extends Error {
  constructor(public readonly role: AgentRole) {
    super(
      `No AI provider is configured for the "${role}" role. Add an API key and model in the server environment.`,
    );
    this.name = "NoProviderError";
  }
}

export type AgentAttempt = {
  provider: ProviderId;
  outcome: "ok" | "provider_error" | "invalid_output";
  detail?: string;
};

export type AgentResult<T> = StructuredResult<T> & { role: AgentRole; attemptsLog: AgentAttempt[] };

/**
 * Runs one agent role (ADR-0013): tries the role's configured providers in order, falling back on provider
 * outages or repeatedly invalid output (AI-10). `exclude` keeps e.g. a reviewer from reviewing its own proposal.
 */
export async function runAgent<S extends z.ZodType>(
  registry: ProviderRegistry,
  role: AgentRole,
  req: StructuredRequest<S>,
  opts: { exclude?: ProviderId[]; only?: ProviderId; onText?: (chunk: string) => void } = {},
): Promise<AgentResult<z.output<S>>> {
  let candidates = registry.forRole(role).filter((p) => !opts.exclude?.includes(p.id));
  if (opts.only) candidates = candidates.filter((p) => p.id === opts.only);
  if (!candidates.length) throw new NoProviderError(role);
  const attemptsLog: AgentAttempt[] = [];
  let lastError: unknown;
  for (const [i, provider] of candidates.entries()) {
    try {
      const res = await generateStructured(
        provider,
        { ...req, timeoutMs: req.timeoutMs ?? registry.config.timeoutMs },
        // Only the preferred provider streams; a fallback after a failure answers in one piece.
        { onText: i === 0 ? opts.onText : undefined },
      );
      attemptsLog.push({ provider: provider.id, outcome: "ok" });
      return { ...res, role, attemptsLog };
    } catch (err) {
      if (err instanceof LlmAbortedError) throw err; // the user cancelled: no retries, no fallback
      lastError = err;
      if (err instanceof LlmProviderError)
        attemptsLog.push({ provider: provider.id, outcome: "provider_error", detail: err.message });
      else if (err instanceof LlmOutputError)
        attemptsLog.push({ provider: provider.id, outcome: "invalid_output", detail: err.message });
      else throw err;
    }
  }
  throw Object.assign(lastError as Error, { attemptsLog });
}

/**
 * Runs the same request independently on each configured provider for a role (e.g. ≥2 architects) and
 * returns every successful result plus the failures. Results are never merged here: disagreements are kept
 * for the user to decide (ADR-0013).
 */
export async function runPanel<S extends z.ZodType>(
  registry: ProviderRegistry,
  role: AgentRole,
  req: StructuredRequest<S>,
  opts: { max?: number } = {},
): Promise<{ results: AgentResult<z.output<S>>[]; failures: AgentAttempt[] }> {
  const providers = registry.forRole(role).slice(0, opts.max ?? 4);
  if (!providers.length) throw new NoProviderError(role);
  const settled = await Promise.allSettled(
    providers.map((p) => runAgent(registry, role, req, { only: p.id })),
  );
  const results: AgentResult<z.output<S>>[] = [];
  const failures: AgentAttempt[] = [];
  settled.forEach((s, i) => {
    if (s.status === "fulfilled") results.push(s.value);
    else
      failures.push({
        provider: providers[i]!.id,
        outcome: s.reason instanceof LlmOutputError ? "invalid_output" : "provider_error",
        detail: (s.reason as Error).message,
      });
  });
  return { results, failures };
}
