import { describe, expect, it } from "vitest";
import { nextShown } from "./text-reveal";

describe("nextShown", () => {
  const text = "x".repeat(1000);

  it("advances at a steady pace when little is waiting", () => {
    const a = nextShown(0, "x".repeat(20), 16);
    expect(a).toBeGreaterThanOrEqual(1);
    expect(a).toBeLessThanOrEqual(3);
  });

  it("always makes progress, even on a very short frame", () => {
    expect(nextShown(5, text, 0.1)).toBe(6);
  });

  it("catches up faster as the backlog grows, clearing even a very large one in about a second", () => {
    let shown = 0;
    let ms = 0;
    while (shown < text.length && ms < 5000) {
      shown = nextShown(shown, text, 16);
      ms += 16;
    }
    expect(shown).toBe(text.length);
    expect(ms).toBeLessThan(1300);
    expect(ms).toBeGreaterThan(300); // but still visibly progressive
    expect(nextShown(0, text, 16)).toBeGreaterThan(nextShown(0, "x".repeat(40), 16));
  });

  it("stops at the end of the text", () => {
    expect(nextShown(998, text, 1000)).toBe(1000);
    expect(nextShown(1000, text, 16)).toBe(1000);
    expect(nextShown(5000, text, 16)).toBe(1000);
  });

  it("never cuts an emoji in half", () => {
    const s = "a😀b".repeat(50);
    let shown = 0;
    while (shown < s.length) {
      shown = nextShown(shown, s, 16);
      const code = s.charCodeAt(shown - 1);
      if (shown < s.length) expect(code >= 0xd800 && code <= 0xdbff, `cut at ${shown}`).toBe(false);
    }
  });
});
