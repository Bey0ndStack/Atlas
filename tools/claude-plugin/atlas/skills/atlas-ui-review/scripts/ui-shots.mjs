// Screenshots of Atlas pages at desktop and phone width, dark and light, plus horizontal-overflow numbers.
// Run from the repo's apps/web folder so "@playwright/test" resolves:
//   BASE=http://localhost:3000 ORG=demo EMAIL=demo@atlas.local PASSWORD=<demo password> \
//   PROJECT=shop-on-aws OUT=/tmp/shots CHROME_PATH=/usr/bin/google-chrome node ui-shots.mjs
// No credentials are stored here; the password comes from the environment and is never printed.
import { chromium } from "@playwright/test";
import fs from "node:fs";

const base = process.env.BASE ?? "http://localhost:3000";
const org = process.env.ORG ?? "demo";
const project = process.env.PROJECT; // optional project slug
const out = process.env.OUT ?? "/tmp/shots";
const email = process.env.EMAIL;
const password = process.env.PASSWORD;
if (!email || !password) throw new Error("Set EMAIL and PASSWORD (a local demo user).");
fs.mkdirSync(out, { recursive: true });

const pages = [
  ["projects", `/w/${org}/projects`],
  ["knowledge", `/w/${org}/knowledge`],
  ["rules", `/w/${org}/rules`],
  ["settings", `/w/${org}/settings`],
  ...(project
    ? [
        ["overview", `/w/${org}/projects/${project}`],
        ["activity", `/w/${org}/projects/${project}/activity`],
        ["project-settings", `/w/${org}/projects/${project}/settings`],
        ["findings", `/w/${org}/projects/${project}/findings`],
      ]
    : []),
];
const sizes = {
  desktop: { width: 1440, height: 900 },
  phone: { width: 390, height: 844, isMobile: true, hasTouch: true },
};

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  args: ["--no-sandbox"],
});
for (const [sizeName, s] of Object.entries(sizes)) {
  for (const theme of ["dark", "light"]) {
    const ctx = await browser.newContext({
      viewport: { width: s.width, height: s.height },
      isMobile: s.isMobile,
      hasTouch: s.hasTouch,
      colorScheme: theme,
    });
    const page = await ctx.newPage();
    await page.goto(`${base}/login`);
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /sign in|log in/i }).click();
    await page.waitForURL(/\/w\//, { timeout: 90000 });
    for (const [name, path] of pages) {
      await page.goto(base + path, { waitUntil: "networkidle" });
      await page.waitForTimeout(500);
      const o = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      const overflow = Math.max(0, o.scrollWidth - o.innerWidth);
      console.log(`${sizeName} ${theme} ${name}: overflow ${overflow}px`);
      await page.screenshot({
        path: `${out}/${sizeName}-${theme}-${name}.png`,
        fullPage: sizeName === "phone",
      });
    }
    await ctx.close();
  }
}
await browser.close();
