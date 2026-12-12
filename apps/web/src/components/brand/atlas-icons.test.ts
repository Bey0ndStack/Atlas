import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ATLAS_ICONS, STAGE_ICONS, type AtlasIconName } from "./atlas-icons";

const names = Object.keys(ATLAS_ICONS) as AtlasIconName[];

describe("Atlas icon set", () => {
  it("has the product concepts the interface needs", () => {
    expect(names).toEqual(
      expect.arrayContaining([
        "requirements",
        "alternatives",
        "design",
        "validation",
        "terraform",
        "review",
        "knowledge",
        "rules",
      ]),
    );
    expect(STAGE_ICONS).toHaveLength(6);
  });

  for (const name of names) {
    const Icon = ATLAS_ICONS[name];
    const svg = renderToStaticMarkup(createElement(Icon));

    it(`${name}: is a decorative 24px-grid outline icon on currentColor`, () => {
      expect(svg).toContain('viewBox="0 0 24 24"');
      expect(svg).toContain('stroke="currentColor"');
      expect(svg).toContain('fill="none"');
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toContain(`data-atlas-icon="${name}"`);
    });

    it(`${name}: draws no dots (no filled shapes, no tiny circles)`, () => {
      expect(svg).not.toMatch(/fill="(?!none)/);
      for (const m of svg.matchAll(/<circle[^>]*\sr="([\d.]+)"/g))
        expect(Number(m[1])).toBeGreaterThanOrEqual(4);
    });
  }

  it("honours size and className", () => {
    const Icon = ATLAS_ICONS.design;
    const svg = renderToStaticMarkup(createElement(Icon, { size: 32, className: "text-brand" }));
    expect(svg).toContain('width="32"');
    expect(svg).toContain("text-brand");
  });
});
