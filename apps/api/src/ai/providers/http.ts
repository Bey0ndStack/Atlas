import { LlmProviderError, type ProviderId } from "../types";

/** fetch with timeout and uniform error mapping. Response bodies are never logged (may echo user content). */
export async function postJson(
  provider: ProviderId,
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number,
  fetchImpl: typeof fetch = fetch,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    const aborted = (err as Error).name === "AbortError";
    throw new LlmProviderError(provider, aborted ? `timed out after ${timeoutMs}ms` : "network error", true);
  } finally {
    clearTimeout(timer);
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
