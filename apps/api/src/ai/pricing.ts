import type { LlmUsage, ProviderId } from "./types";

/**
 * Model prices for cost metering (AI-04). Prices are configuration, never code: providers change them, and a
 * wrong built-in number would silently misreport spend. Set ATLAS_AI_PRICING to a JSON object whose keys are
 * `provider:model` (or `provider:*` for every model of a provider) and whose values give US dollars per million
 * tokens, for example:
 *
 *   {"anthropic:*":{"inputPerMTok":3,"outputPerMTok":15},"openai:text-embedding-3-small":{"inputPerMTok":0.02}}
 *
 * A call whose model has no configured price is metered as `ai.cost.unpriced`, never as zero.
 */
export type ModelPrice = { inputPerMTok: number; outputPerMTok: number };
export type PriceTable = Record<string, ModelPrice>;

export const priceKey = (provider: string, model: string) => `${provider}:${model}`;

export function parsePriceTable(raw: string | undefined): { table: PriceTable; errors: string[] } {
  const table: PriceTable = {};
  const errors: string[] = [];
  if (!raw?.trim()) return { table, errors };
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { table, errors: ["ATLAS_AI_PRICING is not valid JSON"] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    return { table, errors: ["ATLAS_AI_PRICING must be a JSON object"] };
  for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
    const v = value as Partial<ModelPrice> | null;
    const input = v?.inputPerMTok;
    const output = v?.outputPerMTok ?? 0;
    const valid = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
    if (!key.includes(":") || !valid(input) || !valid(output)) {
      errors.push(`ATLAS_AI_PRICING entry "${key}" needs a "provider:model" key and non-negative prices`);
      continue;
    }
    table[key] = { inputPerMTok: input, outputPerMTok: output };
  }
  return { table, errors };
}

/** Exact `provider:model` first, then `provider:*`. The scripted fixture provider is never billed. */
export function lookupPrice(
  table: PriceTable,
  provider: ProviderId | string,
  model?: string,
): ModelPrice | null {
  if (provider === "fixture") return { inputPerMTok: 0, outputPerMTok: 0 };
  return (model ? table[priceKey(provider, model)] : undefined) ?? table[priceKey(provider, "*")] ?? null;
}

/**
 * Cost in micro-US-dollars. A price in dollars per million tokens equals micro-dollars per token, so the product
 * is exact apart from rounding to a whole micro-dollar.
 */
export function costMicroUsd(
  usage: Pick<LlmUsage, "inputTokens"> & Partial<LlmUsage>,
  price: ModelPrice,
): number {
  return Math.round(usage.inputTokens * price.inputPerMTok + (usage.outputTokens ?? 0) * price.outputPerMTok);
}
