// Creates "-tight" copies of the Atlas logo SVGs whose viewBox hugs the artwork, so the logo can be sized
// precisely in UI chrome. Only the viewBox/width/height attributes change; the artwork is untouched.
// Source per file: public/brand/<file> if present (lockups with the Recursive Casual wordmark, made by
// scripts/brand/casual_wordmark.py), otherwise the official kit in public/brand/kit. Usage: CHROME_PATH=/usr/bin/google-chrome node scripts/brand/tighten_logo_kit.mjs
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const KIT = "public/brand/kit";
const OUT = "public/brand";
const PAD = 2; // user units of breathing room around the artwork
const files = readdirSync(KIT).filter((f) => /^atlas-(logo|mark)-.*\.svg$/.test(f));

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
const page = await browser.newPage();
for (const f of files) {
  const src = readFileSync(existsSync(`${OUT}/${f}`) ? `${OUT}/${f}` : `${KIT}/${f}`, "utf8");
  await page.setContent(`<body style="margin:0">${src}</body>`);
  const box = await page.evaluate(() => {
    const svg = document.querySelector("svg");
    const vb = svg.viewBox.baseVal;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    const root = svg.getScreenCTM().inverse();
    for (const el of svg.querySelectorAll("path,circle,rect,ellipse,line,polyline,polygon,use,text")) {
      if (el.closest("defs,clipPath,mask")) continue;
      const b = el.getBBox();
      if (b.width === 0 && b.height === 0) continue;
      // skip a full-canvas background rect if one is present
      if (el.tagName === "rect" && b.width >= vb.width - 0.5 && b.height >= vb.height - 0.5) continue;
      const m = root.multiply(el.getScreenCTM());
      for (const [px, py] of [
        [b.x, b.y],
        [b.x + b.width, b.y],
        [b.x, b.y + b.height],
        [b.x + b.width, b.y + b.height],
      ]) {
        const p = new DOMPoint(px, py).matrixTransform(m);
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      }
    }
    return { x0, y0, x1, y1 };
  });
  const x = box.x0 - PAD,
    y = box.y0 - PAD,
    w = box.x1 - box.x0 + 2 * PAD,
    h = box.y1 - box.y0 + 2 * PAD;
  const tight = src
    .replace(/viewBox="[^"]*"/, `viewBox="${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}"`)
    .replace(/ width="[^"]*"/, ` width="${Math.round(w)}"`)
    .replace(/ height="[^"]*"/, ` height="${Math.round(h)}"`);
  writeFileSync(`${OUT}/${f.replace(".svg", "-tight.svg")}`, tight);
  console.log(f.padEnd(40), `${w.toFixed(1)} x ${h.toFixed(1)}`, `ratio ${(w / h).toFixed(3)}`);
}
await browser.close();
