# ADR-0019: AI cost accounting from an operator-supplied price table

**Status:** Accepted · 2026-12-11 · Relates to [ADR-0013](0013-multi-provider-multi-agent-ai.md) (providers) and
`docs/PRICING.md` (plan prices and allowances).

## Context

AI-04 asks for the cost of each AI call per organization. Provider prices change, differ per model and are not
exposed by the provider responses we use. Hard-coding prices would silently go stale and produce confident but wrong
numbers.

## Decision

- Cost is computed only from an **operator-supplied price table** in `ATLAS_AI_PRICING` (JSON, USD per million
  tokens, keyed `provider:model` then `provider:*`). The code ships **no built-in prices**.
- Cost is stored in `usage_events` as **micro-USD** (`ai.cost.microusd.<provider>`); USD per MTok equals micro-USD
  per token, so no rounding occurs per call.
- A call whose provider/model has no configured price is recorded as `ai.cost.unpriced` and is **never counted as
  zero**. The `fixture` provider is free by definition.
- Hosted embeddings are metered with their own metrics (`embedding.calls.*`, `embedding.tokens.input.*`,
  `embedding.cost.microusd.*`) and do not consume the monthly AI message allowance.
- Every price in the table must be dated and sourced by the operator; `docs/PRICING.md` records the sources and the
  date they were checked (2026-12-11).

## Consequences

- Reports can show cost only for priced calls and must show the unpriced count next to it.
- The monthly allowance still counts messages, not money. A cost-based cap is a follow-up and is **not** part of this
  decision.
- Plan prices in `docs/PRICING.md` are a hypothesis built on assumed token sizes (6000 in / 1500 out per request),
  not on measured traffic. They must be re-checked against real usage once providers run live.
- Payment fees, hosting, database and support costs are not in these numbers.
