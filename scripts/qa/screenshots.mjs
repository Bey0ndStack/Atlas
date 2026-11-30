// Captures desktop (1440) and mobile (390) screenshots of every implemented screen.
// Prereqs: dev server on E2E_BASE_URL (default http://localhost:3000), seeded demo user.
// Usage: CHROME_PATH=/usr/bin/google-chrome node scripts/qa/screenshots.mjs /tmp/shots [light]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const out = process.argv[2] ?? "/tmp/atlas-shots";
const theme = process.argv[3] === "light" ? "light" : "dark";
const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
mkdirSync(out, { recursive: true });

const PUBLIC = [
  ["landing", "/"],
  ["login", "/login"],
  ["register", "/register"],
  ["forgot", "/forgot-password"],
  ["mailbox", "/dev/mailbox"],
  ["404", "/nope-not-here"],
];
const PRIVATE = [
  ["overview", "/w/demo"],
  ["projects", "/w/demo/projects"],
  ["archived-empty", "/w/demo/projects?view=archived"],
  ["new-project", "/w/demo/projects/new"],
  ["project", "/w/demo/projects/storefront-platform"],
  ["settings", "/w/demo/settings"],
];

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {},
);
for (const [device, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["mobile", { width: 390, height: 844 }],
]) {
  const ctx = await browser.newContext({
    viewport,
    deviceScaleFactor: device === "mobile" ? 2 : 1,
    reducedMotion: "reduce",
  });
  await ctx.addInitScript((t) => localStorage.setItem("atlas-theme", t), theme);
  const page = await ctx.newPage();
  const shoot = async (name, path) => {
    await page.goto(base + path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) console.log(`⚠ horizontal overflow ${overflow}px on ${device}/${name}`);
    await page.screenshot({ path: `${out}/${device}-${theme}-${name}.png`, fullPage: true });
  };
  for (const [n, p] of PUBLIC) await shoot(n, p);
  await page.goto(base + "/login");
  await page.getByLabel("Email").fill(process.env.SEED_DEMO_EMAIL ?? "demo@atlas.local");
  await page.getByLabel("Password").fill(process.env.SEED_DEMO_PASSWORD ?? "Atlas-Demo-Local-2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/w\//);
  for (const [n, p] of PRIVATE) await shoot(n, p);
  await ctx.close();
}
await browser.close();
console.log("saved to", out);
