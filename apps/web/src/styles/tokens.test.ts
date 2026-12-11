import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * WCAG 2.2 AA contrast gate for the semantic tokens in tokens.css (both themes).
 * - text pairs need 4.5:1 (SC 1.4.3)
 * - non-text UI (status dots, focus ring, strong borders, canvas edges, primary button edge) needs 3:1 (SC 1.4.11)
 * Run with CONTRAST_REPORT=1 to print every ratio.
 */
const css = readFileSync(join(__dirname, "tokens.css"), "utf8");

function block(selector: RegExp): Record<string, string> {
  const m = css.match(new RegExp(`${selector.source}\\s*\\{([^}]*)\\}`));
  if (!m) throw new Error(`token block not found: ${selector}`);
  const out: Record<string, string> = {};
  for (const d of m[1]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim();
  return out;
}

const dark = block(/:root,\s*\.dark/);
const light = { ...dark, ...block(/html:not\(\.dark\)/) };
const themes = { dark, light } as const;

type RGB = [number, number, number];
function parse(v: string): { rgb: RGB; a: number } {
  const hex = v.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  const rgba = v.match(/^rgba?\(([^)]+)\)$/);
  if (rgba) {
    const p = rgba[1]!.split(",").map((s) => parseFloat(s));
    return { rgb: [p[0]!, p[1]!, p[2]!], a: p[3] ?? 1 };
  }
  throw new Error(`unsupported colour: ${v}`);
}
function lum([r, g, b]: RGB) {
  const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** Resolve a (possibly translucent) token over an opaque backdrop token. */
function over(fg: string, bg: string, theme: Record<string, string>): RGB {
  const f = parse(theme[fg]!);
  const b = parse(theme[bg]!).rgb;
  return f.rgb.map((c, i) => c * f.a + b[i]! * (1 - f.a)) as RGB;
}
export function ratio(theme: Record<string, string>, fg: string, bg: string) {
  const a = lum(over(fg, bg, theme));
  const b = lum(parse(theme[bg]!).rgb);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

const SURFACES = ["--atlas-bg", "--atlas-sidebar", "--atlas-surface", "--atlas-elevated"];
const TEXT_ON_SURFACES = [
  "--atlas-text",
  "--atlas-text-2",
  "--atlas-text-muted",
  "--atlas-accent-text",
  "--atlas-success",
  "--atlas-danger",
  "--atlas-warning",
];
const NON_TEXT_ON_SURFACES = [
  "--atlas-border-focus",
  "--atlas-brand",
  "--atlas-edge",
  "--atlas-control-border",
];

const rows: string[] = [];
for (const [name, theme] of Object.entries(themes)) {
  describe(`${name} theme contrast`, () => {
    for (const s of SURFACES) {
      for (const t of TEXT_ON_SURFACES) {
        it(`${t} on ${s} >= 4.5`, () => {
          const r = ratio(theme, t, s);
          rows.push(`${name}\t${t}\t${s}\t${r.toFixed(2)}`);
          expect(r).toBeGreaterThanOrEqual(4.5);
        });
      }
      for (const t of NON_TEXT_ON_SURFACES) {
        it(`${t} on ${s} >= 3 (non-text)`, () => {
          const r = ratio(theme, t, s);
          rows.push(`${name}\t${t}\t${s}\t${r.toFixed(2)}`);
          expect(r).toBeGreaterThanOrEqual(3);
        });
      }
    }
    it("text on hover rows stays readable", () => {
      for (const t of ["--atlas-text", "--atlas-text-2"])
        expect(ratio(theme, t, "--atlas-hover")).toBeGreaterThanOrEqual(4.5);
    });
    it("primary button label >= 4.5 in rest and hover", () => {
      expect(ratio(theme, "--atlas-btn-text", "--atlas-btn-bg")).toBeGreaterThanOrEqual(4.5);
      expect(ratio(theme, "--atlas-btn-text", "--atlas-btn-bg-hover")).toBeGreaterThanOrEqual(4.5);
    });
    it("primary button is distinguishable from the page (fill or edge >= 3)", () => {
      const fill = ratio(theme, "--atlas-btn-bg", "--atlas-bg");
      const edge =
        theme["--atlas-btn-border"] === "transparent" ? 0 : ratio(theme, "--atlas-btn-border", "--atlas-bg");
      expect(Math.max(fill, edge)).toBeGreaterThanOrEqual(3);
    });
    it("tinted status backgrounds keep status text >= 4.5", () => {
      for (const k of ["success", "danger", "warning"]) {
        const bg = theme[`--atlas-${k}-bg`]!;
        const base = parse(theme["--atlas-bg"]!).rgb;
        const t = parse(bg);
        const flat = t.rgb.map((c, i) => c * t.a + base[i]! * (1 - t.a)) as RGB;
        const fg = parse(theme[`--atlas-${k}`]!).rgb;
        const r = (Math.max(lum(flat), lum(fg)) + 0.05) / (Math.min(lum(flat), lum(fg)) + 0.05);
        expect(r, `${k} on ${k}-bg`).toBeGreaterThanOrEqual(4.5);
      }
    });
  });
}

describe("token parity", () => {
  it("every dark token has a light value (no theme silently inherits dark)", () => {
    const lightOwn = block(/html:not\(\.dark\)/);
    const missing = Object.keys(dark).filter((k) => !(k in lightOwn));
    // theme-independent tokens (shape, motion) are allowed to be shared
    const shared = /radius|--atlas-ease|--atlas-dur|color-scheme/;
    expect(missing.filter((k) => !shared.test(k))).toEqual([]);
  });
});

if (process.env.CONTRAST_REPORT) {
  process.on("exit", () => console.log(rows.join("\n")));
}

describe("no hard-coded colours outside the token file", () => {
  // Scans component/app source; the logo ships as SVG assets in public/, and a mask's #000 is alpha, not colour.
  const root = join(__dirname, "..");
  const files: string[] = [];
  (function walk(dir: string) {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f) && !p.endsWith("tokens.css"))
        files.push(p);
    }
  })(root);
  it("uses tokens, not literals", () => {
    const offenders: string[] = [];
    for (const f of files) {
      readFileSync(f, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (
            /(#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|oklch\()/.test(line) &&
            !/mask-image|themeColor|prefers-color-scheme/.test(line)
          )
            offenders.push(`${f.replace(root, "src")}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(offenders).toEqual([]);
  });
});
