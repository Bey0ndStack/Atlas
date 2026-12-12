/**
 * Pacing for revealing streamed text, so an answer reads like it is being written rather than appearing in
 * bursts: a steady pace when little is waiting, faster when a backlog builds up (so the display never lags far
 * behind the model), and never so slow that it holds the answer back.
 */
const MIN_CHARS_PER_SECOND = 110;
/** A backlog is cleared in about this many seconds, whatever its size. */
const CATCH_UP_SECONDS = 0.25;

/** How many characters of `total` should be visible after `dtMs` more time, given `shown` are visible now. */
export function nextShown(shown: number, total: string, dtMs: number): number {
  if (shown >= total.length) return total.length;
  const backlog = total.length - shown;
  const perSecond = Math.max(MIN_CHARS_PER_SECOND, backlog / CATCH_UP_SECONDS);
  let next = Math.min(total.length, shown + Math.max(1, Math.round((perSecond * dtMs) / 1000)));
  // Never cut between the two halves of an emoji or other astral character.
  const last = total.charCodeAt(next - 1);
  if (next < total.length && last >= 0xd800 && last <= 0xdbff) next++;
  return next;
}
