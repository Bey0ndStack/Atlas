import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { THEME_KEY, THEME_SCRIPT } from "./theme-init";

/** Evaluate the pre-hydration script against a fake document/window. */
function run(opts: { stored?: string | null; systemLight?: boolean; throws?: boolean }) {
  const cls = new Set<string>(["dark"]);
  const doc = {
    classList: { toggle: (c: string, on: boolean) => (on ? cls.add(c) : cls.delete(c)) },
    dataset: {} as Record<string, string>,
    style: {} as Record<string, string>,
  };
  const win = { matchMedia: () => ({ matches: !!opts.systemLight }) };
  const ls = {
    getItem: (k: string) => {
      if (opts.throws) throw new Error("blocked");
      expect(k).toBe(THEME_KEY);
      return opts.stored ?? null;
    },
  };
  new Function(
    "document",
    "window",
    "localStorage",
    THEME_SCRIPT.replace("document.documentElement", "document"),
  )(doc, win, ls);
  return { dark: cls.has("dark"), theme: doc.dataset.theme, scheme: doc.style.colorScheme };
}

describe("theme pre-hydration script", () => {
  it("follows the system when nothing is stored", () => {
    expect(run({ systemLight: true })).toEqual({ dark: false, theme: "light", scheme: "light" });
    expect(run({ systemLight: false })).toEqual({ dark: true, theme: "dark", scheme: "dark" });
  });
  it("an explicit stored choice beats the system", () => {
    expect(run({ stored: "dark", systemLight: true }).theme).toBe("dark");
    expect(run({ stored: "light", systemLight: false }).theme).toBe("light");
  });
  it("ignores garbage and survives blocked storage", () => {
    expect(run({ stored: "pink", systemLight: true }).theme).toBe("light");
    expect(run({ throws: true, systemLight: true }).theme).toBe("light");
  });
  it("is self-contained and hashable for a CSP script-src", () => {
    expect(THEME_SCRIPT).not.toMatch(/\$\{|import|require/);
    const hash = createHash("sha256").update(THEME_SCRIPT).digest("base64");
    expect(hash).toMatch(/^[A-Za-z0-9+/]{43}=$/);
  });
});

describe("browser chrome colours", () => {
  it("viewport themeColor equals the --atlas-bg token in each theme", () => {
    const tokens = readFileSync(join(__dirname, "../styles/tokens.css"), "utf8");
    const layout = readFileSync(join(__dirname, "../app/layout.tsx"), "utf8");
    const dark = tokens.match(/:root,\s*\.dark\s*\{[^}]*--atlas-bg:\s*(#\w+)/)![1];
    const light = tokens.match(/html:not\(\.dark\)\s*\{[^}]*--atlas-bg:\s*(#\w+)/)![1];
    expect(layout).toContain(`(prefers-color-scheme: dark)", color: "${dark}"`);
    expect(layout).toContain(`(prefers-color-scheme: light)", color: "${light}"`);
  });
});
