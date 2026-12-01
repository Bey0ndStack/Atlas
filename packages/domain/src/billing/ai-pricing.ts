import { z } from "zod";

/**
 * AI cost accounting (AI-04, ADR-0019). Atlas ships no prices: provider prices change and differ by contract,
 * so an operator supplies a dated price table copied from the provider's pricing page, with the page URL. A call
 * whose provider and model have no price in effect is recorded as unpriced, never estimated.
 */
export const aiPriceSchema = z.object({
  provider: z.string().min(1),
  model: z.string().min(1),
  kind: z.enum(["chat", "embedding"]).default("chat"),
  /** US dollars per one million input tokens. */
  inputUsdPerMillionTokens: z.number().nonnegative().finite(),
  /** US dollars per one million output tokens (0 for embeddings). */
  outputUsdPerMillionTokens: z.number().nonnegative().finite().default(0),
  /** First day (UTC, YYYY-MM-DD) the price applies. A later entry for the same provider and model supersedes it. */
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Where the price was taken from (the provider's pricing page), so every figure can be checked. */
  source: z.string().url(),
});
export type AiPrice = z.infer<typeof aiPriceSchema>;

export const aiPriceTableSchema = z
  .object({ currency: z.literal("USD"), prices: z.array(aiPriceSchema) })
  .superRefine((t, ctx) => {
    const seen = new Set<string>();
    for (const p of t.prices) {
      const key = `${p.kind}|${p.provider}|${p.model}|${p.effectiveFrom}`;
      if (seen.has(key))
        ctx.addIssue({
          code: "custom",
          message: `Duplicate price for ${p.provider}/${p.model} from ${p.effectiveFrom}`,
        });
      seen.add(key);
    }
  });
export type AiPriceTable = z.infer<typeof aiPriceTableSchema>;

/** The price in effect at `at` for a provider and model, or null when none is configured. */
export function priceFor(
  table: AiPriceTable | null,
  kind: AiPrice["kind"],
  provider: string,
  model: string,
  at: Date,
): AiPrice | null {
  if (!table) return null;
  const day = at.toISOString().slice(0, 10);
  const candidates = table.prices
    .filter((p) => p.kind === kind && p.provider === provider && p.model === model && p.effectiveFrom <= day)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return candidates[0] ?? null;
}

/**
 * Cost in micro-dollars (1 USD = 1,000,000), rounded to the nearest micro-dollar. A price of X USD per million
 * tokens is exactly X micro-dollars per token.
 */
export function costMicroUsd(price: AiPrice, usage: { inputTokens: number; outputTokens?: number }): number {
  return Math.round(
    usage.inputTokens * price.inputUsdPerMillionTokens +
      (usage.outputTokens ?? 0) * price.outputUsdPerMillionTokens,
  );
}
