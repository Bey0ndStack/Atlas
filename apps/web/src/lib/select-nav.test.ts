import { describe, expect, it } from "vitest";
import { firstEnabled, lastEnabled, moveActive, placeMenu, stepEnabled, typeahead } from "./select-nav";

const items = [
  { label: "All sources" },
  { label: "AWS documentation" },
  { label: "Well-Architected", disabled: true },
  { label: "Terraform" },
  { label: "Terraform AWS provider" },
  { label: "Private" },
];

describe("select navigation", () => {
  it("skips disabled items and does not wrap", () => {
    expect(stepEnabled(items, 1, 1)).toBe(3);
    expect(stepEnabled(items, 3, -1)).toBe(1);
    expect(stepEnabled(items, 5, 1)).toBe(5);
    expect(stepEnabled(items, 0, -1)).toBe(0);
  });

  it("finds the first and last enabled item", () => {
    expect(firstEnabled(items)).toBe(0);
    expect(lastEnabled(items)).toBe(5);
    expect(firstEnabled([{ label: "x", disabled: true }])).toBe(-1);
    expect(lastEnabled([])).toBe(-1);
  });

  it("maps navigation keys and ignores the rest", () => {
    expect(moveActive(items, -1, "ArrowDown")).toBe(0);
    expect(moveActive(items, -1, "ArrowUp")).toBe(5);
    expect(moveActive(items, 3, "ArrowDown")).toBe(4);
    expect(moveActive(items, 3, "Home")).toBe(0);
    expect(moveActive(items, 3, "End")).toBe(5);
    expect(moveActive(items, 0, "PageDown")).toBe(5);
    expect(moveActive(items, 5, "PageUp")).toBe(0);
    expect(moveActive(items, 3, "a")).toBeNull();
    expect(moveActive(items, 3, "Enter")).toBeNull();
  });

  it("jumps by typing a prefix", () => {
    expect(typeahead(items, 0, "p")).toBe(5);
    expect(typeahead(items, 0, "terraform a")).toBe(4);
    expect(typeahead(items, 0, "zzz")).toBe(-1);
    expect(typeahead(items, 0, "")).toBe(-1);
  });

  it("cycles through items that share a first letter when it is repeated", () => {
    expect(typeahead(items, 0, "a")).toBe(1);
    expect(typeahead(items, 1, "aa")).toBe(0); // wraps around to "All sources"
    expect(typeahead(items, 3, "t")).toBe(4);
    expect(typeahead(items, 4, "tt")).toBe(3);
  });

  it("never lands on a disabled item", () => {
    expect(typeahead(items, 0, "w")).toBe(-1);
  });
});

describe("menu placement", () => {
  const viewport = { width: 1000, height: 700 };
  const trigger = { top: 100, bottom: 136, left: 200, width: 220 };

  it("opens below when it fits", () => {
    const p = placeMenu(trigger, viewport, 200);
    expect(p.placement).toBe("below");
    expect(p.top).toBe(142);
    expect(p.width).toBe(220);
    expect(p.maxHeight).toBeGreaterThanOrEqual(200);
  });

  it("flips above near the bottom edge", () => {
    const p = placeMenu({ ...trigger, top: 620, bottom: 656 }, viewport, 240);
    expect(p.placement).toBe("above");
    expect(p.top + Math.min(240, p.maxHeight)).toBeLessThanOrEqual(620);
  });

  it("caps the height and stays inside the viewport horizontally", () => {
    const p = placeMenu({ ...trigger, left: 900 }, viewport, 900, { minWidth: 260 });
    expect(p.maxHeight).toBeLessThanOrEqual(288);
    expect(p.left + p.width).toBeLessThanOrEqual(viewport.width - 8);
    expect(p.width).toBe(260);
  });

  it("keeps a usable height when there is little room on either side", () => {
    const p = placeMenu({ top: 150, bottom: 186, left: 10, width: 120 }, { width: 400, height: 340 }, 300);
    expect(p.maxHeight).toBeGreaterThanOrEqual(96);
  });
});
