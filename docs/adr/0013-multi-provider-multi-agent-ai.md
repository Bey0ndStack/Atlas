# ADR-0013: Multi-provider, multi-agent AI

**Status:** Accepted · 2026-11-30 · Refines [AI_DESIGN.md](../AI_DESIGN.md)

## Context

BeyondStack wants Claude, OpenAI, Gemini and Grok used together as cooperating agents rather than one model.

## Decision

- One `LlmProvider` interface (structured JSON output, timeout, usage) with adapters for **Anthropic** (Messages
  API), **OpenAI** (Chat Completions, JSON mode), **Google Gemini** (generateContent, JSON response type) and
  **xAI Grok** (OpenAI-compatible Chat Completions). Adapters use `fetch` directly; keys and models come from
  server env (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, `*_MODEL`).
- A provider with no key is **disabled and reported**, never silently skipped in a way that changes results.
- **Agents are roles, providers are assignments** (configurable): _analyst_ (requirements extraction),
  _architects_ (≥2 independent proposals on different providers), _reviewer_ (cross-critique), _explainer_.
  Defaults: analyst → Claude, architects → Claude + OpenAI (+ Gemini/Grok when configured), reviewer → a provider
  that did not author the proposal.
- Every agent output is validated with Zod; invalid output gets ≤2 repair attempts, then fails safely.
- The orchestrator never merges disagreements silently: conflicting values are recorded as separate
  `proposed` values with their source agent, for the user to decide. Deterministic validation runs on all
  proposals regardless of which model produced them.
- Tests use a `fixture` provider that replays recorded responses; it is refused when `NODE_ENV=production`.

## Consequences

- Diversity of proposals and a built-in second opinion; no lock-in to one vendor.
  − Higher token cost: metered per provider and capped by plan entitlements.
  − Provider APIs drift; adapters are small and covered by contract tests.
