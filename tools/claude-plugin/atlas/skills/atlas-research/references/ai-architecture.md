# AI architecture — how Atlas thinks and how to evolve it

**Evidence date: 2026-12-11** (repo docs + live evaluation, `atlas-project/references/ai-evals.md`). Proposals are **[J]**.

## What exists (evidence)

- Providers: Anthropic, OpenAI, Gemini, xAI behind one `LlmClient`; roles (analyst, architect, reviewer) with fallback; independent architect panel + reviewer on another provider; schema-validated structured output with ≤2 repairs; metering and a monthly call allowance; cost per call from a dated price table.
- AI proposes, the user decides (provenance). The model never writes Terraform; the generator is deterministic.
- Knowledge base: pgvector (512-d), allowlisted fetch, chunking, citations, injection flags. Default embedder `atlas-hash-v1` is **lexical, not semantic**; semantic retrieval needs `ATLAS_EMBEDDINGS=openai|gemini` + re-ingest + `npm run kb -- eval`. Recall@5 = 1.00 was measured on an implementer-written question set only; an independent set (#118) is pending.
- Atlas "learns" from users only through data it stores per project (requirements revisions, decisions, overrides, comments). There is **no model training and no cross-customer learning**; private documents are tenant-scoped.

## What the evaluation says

- Claude (haiku-5-5 and sonnet-5-5) wrote syntactically sound AWS Terraform (0 argument/reference issues in 17 outputs), respected unknowns, and flagged semantic problems, but obeyed an explicit "public database" request and varied from run to run. **[J]** → keep the LLM out of the _write_ path of Terraform; use it for _explain, review, translate-requirements_.
- Current Claude models reject `temperature` and (sonnet) forced `tool_choice`; native JSON-schema output works. **[J]** Prefer `output_config.format = json_schema` over the tool-call trick for structured output where the provider supports it; keep the tool path as fallback. Remove hard-coded temperatures from adapters unless verified per model.

## Proposals (ranked **[J]**)

1. **Ship the adapter fix and add a live smoke test** (opt-in, key from env) per provider/model in CI-nightly: one structured call per agent role. Catches API drift like the temperature/tool_choice change before users do.
2. **Evaluation harness in the repo** (`scripts/eval/`): the 4 IR fixtures, naive/strict prompts, static checker, results JSON; key-free mode with recorded responses. Add to CI as a regression test for prompts and for the generator.
3. **Partial generation with required variables** when properties are `unknown` (today: full refusal). Claude's behaviour in the evaluation (variables without default + "open questions") is the target UX; keep the _refuse_ path for blocking security findings.
4. **LLM reviewer of generated Terraform** (semantic checks the generator cannot do: port/image mismatch, mutable tags, missing health checks). Output = findings with `source: ai-review`, never a patch; measure precision on seeded defects.
5. **Atlas MCP server** (read: approved architecture, rules, findings; write: propose edits as new versions). Mirrors what HashiCorp and Spacelift expose; lets Claude Code and other agents work inside Atlas's governance (`competitors.md`).
6. **Model routing and cost.** In the evaluation Haiku matched Sonnet on syntax, so use the cheaper model for extraction/formatting and reserve Sonnet-class models for architecture trade-offs; **verify on a reasoning-heavy set first** (not tested). Use prompt caching for the stable system prompt + IR prefix, and count real tokens to replace the 6,000/1,500 assumption in `docs/PRICING.md`. Add a cost-based cap next to the call allowance.
7. **Retrieval quality.** Run the semantic-embedding comparison with real keys; build the independent 30+ question set; add groundedness checks (every claim cites a passage) and refusal when retrieval is empty.
8. **Streaming and progress events** (AI-10); persist partial results; make analysis idempotent so Retry (UX #1) is safe.
9. **Guardrails against drift:** golden IR→Terraform tests stay; add property-based tests (any approved IR either generates or returns a blocker); fuzz IR text for HCL injection (exists for escapes).
10. **Feedback loop (opt-in):** capture user edits to AI proposals (accepted / edited / rejected) as evaluation data per project to tune prompts and scoring weights; no training on customer data without consent.

## Risks

Prompt injection via retrieved documents and user files (tests exist); provider outages (fallback exists; test it live); model deprecations (pin model ids per task in config, alert on 4xx `deprecated`); cost runaway (call allowance counts calls, not cost).

## Sources

`docs/AI_DESIGN.md`, `docs/adr/0013`, `docs/adr/0016`, `docs/adr/0019`, `docs/PRICING.md`; live API behaviour observed 2026-12-11 (see `ai-evals.md`). Re-fetch Anthropic API docs for current model parameters on the next refresh — not done here.
