"use client";

import { useEffect, useRef, useState } from "react";
import { nextShown } from "@/lib/text-reveal";

/**
 * Reveals `target` progressively and returns the visible part. `target` may keep growing while it is revealed
 * (a streaming answer); the visible text follows it. `from` is how much is already on screen (a streamed answer
 * handing over to the stored message), so nothing is shown twice. With reduced motion, or `enabled: false`, the
 * whole text is shown at once.
 */
export function useRevealedText(
  target: string,
  { enabled = true, from = 0 }: { enabled?: boolean; from?: number } = {},
) {
  const reduced =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
  const instant = !enabled || reduced;
  const [shown, setShown] = useState(() => (instant ? target.length : Math.min(from, target.length)));
  const targetRef = useRef(target);
  targetRef.current = target;
  const shownRef = useRef(shown);

  useEffect(() => {
    if (instant) {
      shownRef.current = target.length;
      setShown(target.length);
      return;
    }
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 100); // a background tab must not reveal everything in one jump
      last = now;
      const total = targetRef.current;
      if (shownRef.current > total.length) shownRef.current = total.length;
      if (shownRef.current < total.length) {
        shownRef.current = nextShown(shownRef.current, total, dt);
        setShown(shownRef.current);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [instant, target.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const text = target.slice(0, instant ? target.length : shown);
  return { text, complete: text.length >= target.length, shownLength: text.length };
}
