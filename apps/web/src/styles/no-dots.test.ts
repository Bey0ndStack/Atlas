import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The interface has no dots (ADR-0021): status is an icon with a shape (a check, a triangle, an octagon), lists
 * use dashes, separators are en dashes, and decorative grids are lines. This scan keeps them from coming back.
 */
const root = join(__dirname, "..");
const files: string[] = [];
(function walk(dir: string) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f)) files.push(p);
  }
})(root);

const RULES: { name: string; pattern: RegExp; why: string }[] = [
  { name: "status dot component", pattern: /\bStatusDot\b/, why: "use StatusIcon (a shaped icon)" },
  { name: "atlas-dot class", pattern: /\batlas-dot\b/, why: "use StatusIcon" },
  {
    name: "dot-grid background",
    pattern: /atlas-dot-grid|BackgroundVariant\.Dots/,
    why: "use lines, not dots",
  },
  { name: "bullet list marker", pattern: /\blist-disc\b/, why: "use list-dash" },
  { name: "middle-dot separator", pattern: /·/, why: "use an en dash (–) or a comma" },
  { name: "bullet glyph", pattern: /[•●○◦]/, why: "use an icon or a dash" },
  {
    name: "round dot element",
    pattern: /\bsize-1\.5\b[^"]*\brounded-full\b|\brounded-full\b[^"]*\bsize-1\.5\b/,
    why: "no decorative dots",
  },
];

describe("no dots in the interface", () => {
  for (const r of RULES) {
    it(`has no ${r.name}`, () => {
      const hits: string[] = [];
      for (const f of files)
        readFileSync(f, "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (r.pattern.test(line))
              hits.push(`${f.replace(root, "src")}:${i + 1}: ${line.trim().slice(0, 100)}`);
          });
      expect(hits, `${r.why}\n${hits.join("\n")}`).toEqual([]);
    });
  }
});
