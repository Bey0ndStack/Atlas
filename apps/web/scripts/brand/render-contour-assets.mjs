#!/usr/bin/env node
/**
 * Renders every static Contour brand asset (ADR-0018, palette per ADR-0021) from one definition, using the product font.
 * Usage (from apps/web): node scripts/brand/render-contour-assets.mjs
 * Needs Playwright's Chromium, or CHROME_PATH pointing at a Chrome binary.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const pub = (f) => path.join(web, "public", f);
// Embedded as data URLs: a page created with setContent cannot load file:// fonts.
const font = (w) =>
  `data:font/woff2;base64,${readFileSync(path.join(web, "src/app/fonts", `SchibstedGrotesk-${w}.woff2`)).toString("base64")}`;

const THEMES = {
  dark: {
    bg: "#14171b",
    tile: "#1c2025",
    border: "#3a414a",
    ink: "#e6e9ed",
    muted: "#8f97a3",
    accent: "#8fb4f0",
  },
  light: {
    bg: "#fafbfc",
    tile: "#eef1f5",
    border: "#c4ccd5",
    ink: "#171a1f",
    muted: "#596170",
    accent: "#2f5fb3",
  },
};

/** The mark: an "A" of three contour lines; the innermost carries the accent. `bleed` drops the tile corners. */
function markSvg(t, { size = 32, stroke = 2, bleed = false } = {}) {
  const tile = bleed
    ? `<rect width="32" height="32" fill="${t.tile}"/>`
    : `<rect x="0.5" y="0.5" width="31" height="31" rx="8" fill="${t.tile}" stroke="${t.border}"/>`;
  // Full-bleed icons (app icons) get the artwork at 78% so platform masks never clip it.
  const open = bleed ? `<g transform="translate(3.52 3.52) scale(0.78)">` : "<g>";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${tile}${open}<path d="M5 25 L16 6 L27 25" fill="none" stroke="${t.ink}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/><path d="M10 25 L16 14.5 L22 25" fill="none" stroke="${t.ink}" stroke-opacity="0.62" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/><path d="M14 25 L16 21.5 L18 25" fill="none" stroke="${t.accent}" stroke-width="${stroke + 0.2}" stroke-linejoin="round" stroke-linecap="round"/></g></svg>`;
}

const page = (body, w, h, bg) => `<!doctype html><html><head><style>
@font-face{font-family:S;src:url(${font(400)}) format("woff2");font-weight:400}
@font-face{font-family:S;src:url(${font(600)}) format("woff2");font-weight:600}
html,body{margin:0;width:${w}px;height:${h}px;background:${bg};font-family:S,sans-serif;overflow:hidden}
</style></head><body>${body}</body></html>`;

function lockup(t, h) {
  return `<div style="display:flex;align-items:center;gap:${h * 0.3}px">${markSvg(t, { size: h })}<div><div style="font-weight:600;font-size:${h * 0.6}px;line-height:1;letter-spacing:-0.035em;color:${t.ink}">Atlas</div><div style="font-size:${h * 0.31}px;line-height:1.2;color:${t.muted};margin-top:1px">by BeyondStack</div></div></div>`;
}

// Vector files that need no font.
writeFileSync(pub("favicon.svg"), markSvg(THEMES.dark));
writeFileSync(pub("brand/atlas-mark-dark.svg"), markSvg(THEMES.dark));
writeFileSync(pub("brand/atlas-mark-light.svg"), markSvg(THEMES.light));

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
const ctx = await browser.newContext({ deviceScaleFactor: 1 });
const tab = await ctx.newPage();
async function shot(file, html, w, h, opts = {}) {
  await tab.setViewportSize({ width: w, height: h });
  await tab.setContent(html);
  await tab.evaluate(async () => {
    await document.fonts.ready;
    if (![...document.fonts].some((f) => f.status === "loaded") && document.body.innerText.trim())
      throw new Error("Schibsted Grotesk did not load");
  });
  await tab.screenshot({ path: pub(file), omitBackground: Boolean(opts.transparent) });
}
const center = (inner) =>
  `<div style="height:100%;display:flex;align-items:center;justify-content:center">${inner}</div>`;

await shot(
  "favicon-16.png",
  page(markSvg(THEMES.dark, { size: 16, stroke: 2.8 }), 16, 16, "transparent"),
  16,
  16,
  { transparent: true },
);
await shot(
  "favicon-32.png",
  page(markSvg(THEMES.dark, { size: 32, stroke: 2.4 }), 32, 32, "transparent"),
  32,
  32,
  { transparent: true },
);
await shot(
  "apple-touch-icon.png",
  page(markSvg(THEMES.dark, { size: 180, bleed: true }), 180, 180, THEMES.dark.tile),
  180,
  180,
);
await shot(
  "icon-512.png",
  page(markSvg(THEMES.dark, { size: 512, bleed: true }), 512, 512, THEMES.dark.tile),
  512,
  512,
);
for (const [name, t] of Object.entries(THEMES))
  await shot(`brand/atlas-logo-${name}.png`, page(center(lockup(t, 96)), 560, 160, t.bg), 560, 160);

const og = `<div style="height:100%;box-sizing:border-box;padding:88px 96px;display:flex;flex-direction:column;justify-content:space-between;background:${THEMES.dark.bg};background-image:linear-gradient(${THEMES.dark.tile} 1px,transparent 1px),linear-gradient(90deg,${THEMES.dark.tile} 1px,transparent 1px);background-size:56px 56px">
${lockup(THEMES.dark, 76)}
<div><div style="font-weight:600;font-size:72px;line-height:1.02;letter-spacing:-0.04em;color:${THEMES.dark.ink}">Design smarter.<br/><span style="color:${THEMES.dark.muted}">Build confidently.</span></div>
<div style="margin-top:28px;font-size:26px;color:${THEMES.dark.muted}">AWS architecture you can check, <span style="color:${THEMES.dark.accent}">before</span> you build it.</div></div></div>`;
await shot("atlas-og-image.png", page(og, 1200, 630, THEMES.dark.bg), 1200, 630);

await browser.close();
console.log("Contour assets written to public/ and public/brand/");
