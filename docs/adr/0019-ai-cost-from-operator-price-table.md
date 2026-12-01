# ADR-0019: AI cost per call from an operator-supplied, dated price table

**Status:** Accepted · 2026-12-01 · Closes the AI-04 cost gap from the post-M5 audit (#117); builds on ADR-0013

## Context

AI-04 requires token usage **and cost per call** to be metered per organization. Atlas already recorded calls and
tokens (and, since #116, hosted embedding characters and tokens), but no cost. Provider prices change, differ by
model, region, tier, batch/cached input and negotiated contract, and cannot be fetched from a stable public API.
Hard-coding prices from memory would put invented numbers into billing data; that is not acceptable.

## Decision

1. **Atlas ships no prices.** An operator supplies a price table as JSON through `ATLAS_AI_PRICING_FILE`
   (schema `aiPriceTableSchema` in `packages/domain/src/billing/ai-pricing.ts`):
   `{ "currency": "USD", "prices": [{ provider, model, kind: "chat" | "embedding", inputUsdPerMillionTokens,
outputUsdPerMillionTokens, effectiveFrom: "YYYY-MM-DD", source: "<pricing page URL>" }] }`.
   Every entry names the page it was copied from, so every figure can be checked. An invalid file stops the API
   at startup rather than producing wrong costs.
2. **Price in effect at call time.** For each call, the latest entry for the same kind, provider and model with
   `effectiveFrom` on or before the call's UTC day is used. Changing prices means adding a dated entry, never
   editing history.
3. **Exact arithmetic.** Cost is stored in integer micro-dollars: X USD per million tokens is exactly X
   micro-dollars per token, rounded once per call. Events: `ai.cost.microusd` and `ai.cost.microusd.<provider>`.
4. **No estimate without a price.** A call without a price in effect, or an embedding call whose provider reports
   no tokens (Gemini batch), is recorded as `ai.unpriced.<kind>.<provider>`. Unpriced calls are counted, not
   guessed.
5. **Limits stay on calls and characters**, checked before the provider is called (`aiMessagesPerMonth`,
   `embeddingCharactersPerMonth`). Cost is accounting, not a limit, until payments exist (BILL-03).
6. `GET /api/v1/ai/providers` reports whether a table is loaded and how many entries it has, never the prices.

## Consequences

- With no table (the default, and in every test and CI run), all calls are unpriced. Cost figures exist only
  where an operator has configured and sourced them.
- Discounts (cached input, batch APIs, committed use) are not modelled; an operator can enter the effective rate
  they pay as a dated entry, with its source.
- Costs are per organization in `usage_events`; showing them to admins belongs with BILL-02.
