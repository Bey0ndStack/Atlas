// Renders PNG app icons from public/favicon.svg and a logo preview sheet, using Playwright + Chrome.
// Usage: CHROME_PATH=/usr/bin/google-chrome node scripts/brand/render_icons.mjs [previewPath]
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const b = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
const page = await b.newPage();
const fav = readFileSync("public/favicon.svg", "utf8");
for (const [file, size] of [
  ["public/favicon-32x32.png", 32],
  ["public/apple-touch-icon.png", 180],
  ["public/icon-192.png", 192],
  ["public/icon-512.png", 512],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}svg{display:block;width:${size}px;height:${size}px}</style>${fav}`,
  );
  await page.screenshot({ path: file, omitBackground: true });
}
const preview = process.argv[2];
if (preview) {
  const svg = (n) => readFileSync(`public/brand/${n}.svg`, "utf8").replaceAll("atlas-holo", `holo-${n}`);
  await page.setViewportSize({ width: 900, height: 420 });
  await page.setContent(`<style>body{margin:0;display:grid;grid-template-columns:1fr 1fr}div{padding:40px;display:flex;flex-direction:column;gap:28px}</style>
  <div style="background:#050505">${svg("atlas-logo-dark").replace("<svg", '<svg height="56"')}${svg("atlas-mark-dark").replace("<svg", '<svg height="96"')}${fav.replace("<svg", '<svg height="16" width="16"')}</div>
  <div style="background:#fff">${svg("atlas-logo-light").replace("<svg", '<svg height="56"')}${svg("atlas-mark-light").replace("<svg", '<svg height="96"')}</div>`);
  await page.screenshot({ path: preview });
}
await b.close();
