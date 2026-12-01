import { RateLimitError } from "@/server/errors";

/**
 * Fixed-window in-memory rate limiter. Adequate for a single-instance MVP; replace the store with
 * Redis before running more than one app instance (tracked in the backlog, Milestone 9).
 */
type Window = { count: number; resetAt: number };
const store = new Map<string, Window>();

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): void {
  const current = store.get(key);
  if (!current || current.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    if (store.size > 10_000) sweep(now);
    return;
  }
  current.count += 1;
  if (current.count > limit) {
    throw new RateLimitError(Math.ceil((current.resetAt - now) / 1000));
  }
}

function sweep(now: number) {
  for (const [k, w] of store) if (w.resetAt <= now) store.delete(k);
}

export function resetRateLimits() {
  store.clear();
}
