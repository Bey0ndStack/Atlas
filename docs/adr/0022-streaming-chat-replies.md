# ADR-0022: Streaming chat replies over Server-Sent Events

**Status:** Accepted – 2026-12-12 – Implements V1 criterion AI-10 (streaming part). Extends
[ADR-0013](0013-multi-provider-multi-agent-ai.md).

## Context

The requirements chat waited for the whole structured analyst answer before showing anything, which on a real model
is several seconds of nothing. The owner wants Atlas to answer the way Claude does: text appearing progressively.
The analyst's answer is a structured object (reply, extracted requirements, questions), validated against a schema,
so streaming must not weaken validation.

## Decision

- **Endpoint.** `POST /api/v1/orgs/:org/projects/:project/requirements/messages/stream` and `…/messages/retry/stream`
  respond with `text/event-stream`. Events: `delta {text}` (more of the reply), `done {state}` (the same state the
  non-streaming endpoint returns), `error {status, code, message, retryable}`. The old JSON endpoints stay.
- **Only the reply is streamed.** `reply` is the first field of the analyst schema. The Anthropic adapter forces a
  tool call and streams `input_json_delta`; `ReplyStreamExtractor` decodes the `reply` string incrementally
  (escapes, split surrogate pairs, split `\uXXXX`). Everything else is read from the complete result.
- **Validation always runs on the complete text.** Streaming never bypasses schema validation, requirement
  guardrails or approvals. If validation fails, the server repairs or falls back without streaming and the
  client replaces the live text with the final state.
- **Only the first attempt of the first provider streams.** Repairs and fallbacks run non-streamed so the user never
  sees text from an attempt that is later discarded.
- **Errors before the first byte stay normal JSON errors.** Headers are sent lazily on the first event, so a 400,
  403, 404 or a 502 `ai_unavailable` still arrives as a regular response with its status code.
- **Cancel = disconnect.** If the client closes the connection (Stop button, Esc, navigation) the model call is
  aborted. The user's message is kept, the run is recorded with outcome `cancelled`, and nothing is applied.
- **Transport.** The server sends `Cache-Control: no-cache, no-transform`, `X-Accel-Buffering: no` and a 15s
  heartbeat comment. Caddy routes the two stream paths to the API with `flush_interval -1` and without
  compression; other API paths keep `encode zstd gzip`.
- **Client.** `lib/sse.ts` parses the stream; `useRevealedText` reveals text at a paced rate (at least 110
  characters per second, catching up within 0.25 s when a burst arrives) so output never flashes in blocks; a
  shimmering "Atlas is thinking" line shows before the first token; a caret marks the live end; the Send button turns
  into Stop. Screen readers get the final text once (`aria-live="off"` on the live bubble, full text in `sr-only`).
- **Testing.** `ATLAS_AI_FIXTURES` replies stream in 7-character pieces; `ATLAS_AI_FIXTURE_STREAM_MS` adds a pause
  between pieces for demos and E2E. The fixture provider is refused in production as before.

## Consequences

- First visible text arrives with the model's first tokens instead of after the whole answer.
- Real-provider streaming is verified by unit tests against recorded Anthropic event shapes, not against the live
  API; it needs a smoke test with a key before it is called verified in production.
- Gemini and OpenAI-compatible adapters do not stream yet; they run the normal path and the client still shows the
  reply (revealed at a paced rate). Adding `stream()` to them is additive.
- The stream path depends on the reverse proxy not buffering. The Caddyfile rule is validated by CI (`caddy
validate`) but its runtime behavior is only confirmed on a real deployment.
