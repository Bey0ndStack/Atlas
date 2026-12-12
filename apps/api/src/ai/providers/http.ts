import { LlmAbortedError, LlmProviderError, type ProviderId } from "../types";

/** fetch with timeout and uniform error mapping. Response bodies are never logged (may echo user content). */
export async function postJson(
  provider: ProviderId,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (signal?.aborted) {
    clearTimeout(timer);
    throw new LlmAbortedError(provider);
  }
  signal?.addEventListener("abort", onAbort, { once: true });
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (signal?.aborted) throw new LlmAbortedError(provider);
    const aborted = (err as Error).name === "AbortError";
    throw new LlmProviderError(provider, aborted ? `timed out after ${timeoutMs}ms` : "network error", true);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
  if (!res.ok) {
    const retryable = res.status === 429 || res.status >= 500;
    throw new LlmProviderError(provider, `HTTP ${res.status}`, retryable, res.status);
  }
  try {
    return await res.json();
  } catch {
    throw new LlmProviderError(provider, "invalid JSON response envelope", true, res.status);
  }
}

/**
 * POST that returns the live Response for a streaming (SSE) call. `timeoutMs` bounds the whole call, headers and
 * body; `signal` is the caller's cancel. Call `cleanup()` when done reading (also on errors).
 */
export async function postStream(
  provider: ProviderId,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<{ res: Response; cleanup: () => void; timedOut: () => boolean }> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const cleanup = () => {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  };
  if (signal?.aborted) {
    cleanup();
    throw new LlmAbortedError(provider);
  }
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "text/event-stream", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    cleanup();
    if (signal?.aborted) throw new LlmAbortedError(provider);
    const aborted = (err as Error).name === "AbortError";
    throw new LlmProviderError(provider, aborted ? `timed out after ${timeoutMs}ms` : "network error", true);
  }
  if (!res.ok) {
    cleanup();
    const retryable = res.status === 429 || res.status >= 500;
    throw new LlmProviderError(provider, `HTTP ${res.status}`, retryable, res.status);
  }
  if (!res.body) {
    cleanup();
    throw new LlmProviderError(provider, "response had no body", true, res.status);
  }
  return { res, cleanup, timedOut: () => timedOut };
}
