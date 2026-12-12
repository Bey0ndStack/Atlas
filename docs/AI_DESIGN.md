# AI Design

**Status:** provider layer implemented in `apps/api/src/ai` (ADR-0013): Anthropic, OpenAI, Gemini and xAI adapters,
schema-validated structured output with ≤2 repairs, role-based agents with fallback, an independent architect
panel, usage metering and monthly limits. Domain prompts (requirements extraction, alternatives) build on it.

## Principles

- The AI **proposes**; users **decide**. The model can produce `inferred` or `proposed` values only —
  never `specified` or `approved` (enforced by the provenance schema).
- **Structured outputs only.** Every model response used by the system is validated against a Zod/JSON
  Schema. A response that fails validation is never persisted; it is retried with the validation error or
  surfaced as a safe failure.
- **The model never writes Terraform.** HCL comes from deterministic templates ([TERRAFORM_GENERATION.md](TERRAFORM_GENERATION.md)).
- **Valid JSON is not trusted JSON.** Model-produced architecture passes the same deterministic validator as
  user edits.
- All model requests are **server-side**; keys come from server env; nothing reaches the client bundle.

## LLM abstraction (M2)

```ts
interface LlmClient {
  generateStructured<T>(req: { task: TaskId; system: string; messages: Msg[]; schema: ZodType<T>; tools?: Tool[] }): Promise<Result<T>>;
  stream(req: …): AsyncIterable<Delta>;
}
```

- Provider adapters behind one interface; model chosen per task (`extract_requirements`,
  `clarify`, `propose_alternatives`, `explain_finding`) from config, not code.
- Retries with backoff on transient errors; bounded retries on schema failures; timeouts.
- Token usage recorded to `usage_events` and checked against plan entitlements before the call.

## Requirements extraction

Input: conversation + current Requirements IR. Output: a _patch_ of tracked values. Rules:
facts the user stated → `specified` with `source.ref = messageId`; model guesses → `inferred` with
rationale; anything else stays `unknown`. The server applies the patch, bumps `revision`, and runs
`findMissingRequirements()` to choose ≤ 3 clarification questions.

## Alternatives (M3)

Deterministic pattern selection narrows candidates from requirements (e.g. containers → ECS Fargate,
EKS, EC2+Docker). The model parameterizes and explains; values it sets are `proposed`. Scoring is rule-based
and explainable; the model writes the narrative, not the numbers. Kubernetes is never the default.

## Streaming (ADR-0022)

The requirements chat can stream the analyst's `reply` while the model is still answering
(`POST …/requirements/messages/stream`, `…/messages/retry/stream`; events `delta`, `done`, `error`). Rules:

- The structured result is still validated in full before anything is applied; streaming only shows the reply early.
- Only the first attempt of the first provider streams; repairs and fallbacks run silently and the client replaces
  the live text with the final state.
- Closing the connection cancels the model call; the user's message is kept and the run is recorded as `cancelled`.
- A provider adapter opts in by implementing `stream()`; the Anthropic adapter does, others use the normal path.
- Tests: `apps/api/src/ai/streaming.test.ts`, `reply-stream.test.ts`, `sse.test.ts`,
  `apps/api/test/requirements-stream.test.ts`. Fixture replies stream in 7-character pieces (set
  `ATLAS_AI_FIXTURE_STREAM_MS` to slow them down for demos).

## Prompt injection

User text and retrieved documents are **data**: placed in delimited data sections, never concatenated
into instructions; tool calls are allow-listed and validated; outputs are schema-checked; retrieved text
cannot trigger actions. Tests include injected instructions in user input and in knowledge documents.
