import { expect, test, type Page } from "@playwright/test";

/**
 * Phone layout guard. On a 390px screen no page may scroll sideways, and the workspace navigation is the bottom
 * tab bar. This is the regression test for a table whose hidden "Actions" label escaped its scroll box and
 * widened the whole knowledge page to about twice the screen (ADR-0021).
 * Needs the demo user (npm run db:seed), like the other journeys.
 */
test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

const ORG = "demo";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill("demo@atlas.local");
  await page.getByLabel("Password").fill(process.env.SEED_DEMO_PASSWORD ?? "Atlas-Demo-Local-2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`/w/${ORG}$`));
}

const PHONE_WIDTH = 390;

/**
 * Widest thing on the page. Compared with the fixed phone width, not with `clientWidth`: when content is too wide a
 * mobile browser widens the layout viewport to fit it, so `clientWidth` grows with the bug and hides it.
 */
const widths = (page: Page) =>
  page.evaluate(() => {
    const rightmost = [...document.body.querySelectorAll("*")].reduce((max, el) => {
      // Content inside its own horizontal scroller may be wider than the screen; the scroller itself may not.
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX;
        if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return max;
      }
      const r = el.getBoundingClientRect();
      return r.width === 0 ? max : Math.max(max, Math.ceil(r.right));
    }, 0);
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      innerWidth: window.innerWidth,
      rightmost,
    };
  });

test("workspace pages fit a phone screen and use the bottom tab bar", async ({ page }) => {
  await signIn(page);

  // Make sure the knowledge table has a row, so the layout that broke before is actually on the page.
  const created = await page.request.post(`/api/v1/orgs/${ORG}/knowledge/sources`, {
    headers: { origin: new URL(page.url()).origin },
    data: {
      name: `Phone layout check ${Date.now()}`,
      content: "Private notes used to check that the sources table fits a phone screen. ".repeat(3),
    },
  });
  expect(created.ok(), `creating the check document failed (${created.status()})`).toBe(true);
  const sourceId = ((await created.json()) as { source: { id: string } }).source.id;
  const origin = new URL(page.url()).origin;

  try {
    const pages: [string, string | RegExp][] = [
      [`/w/${ORG}`, "Welcome back"],
      [`/w/${ORG}/projects`, "Projects"],
      [`/w/${ORG}/knowledge`, "Knowledge base"],
      [`/w/${ORG}/rules`, "Rule registry"],
      [`/w/${ORG}/settings`, "Settings"],
      // A project: the chat, the requirements list, the activity page and the project settings (ADR-0023).
      [`/w/${ORG}/projects/storefront-platform`, "Storefront platform"],
      [`/w/${ORG}/projects/storefront-platform/activity`, "Storefront platform"],
      [`/w/${ORG}/projects/storefront-platform/settings`, "Storefront platform"],
    ];
    for (const [path, heading] of pages) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: heading, level: 1 }).first()).toBeVisible();
      const fits = async (what: string) => {
        const w = await widths(page);
        expect(
          Math.max(w.scrollWidth, w.rightmost),
          `${what} is wider than a ${PHONE_WIDTH}px phone: ${JSON.stringify(w)}`,
        ).toBeLessThanOrEqual(PHONE_WIDTH);
      };
      await fits(path);
      if (path.endsWith("/knowledge")) {
        // The Sources tab holds the table that once pushed the whole page to twice the screen.
        await page.getByRole("tab", { name: /^Sources/ }).click();
        await expect(page.getByTestId(/^source-/).first()).toBeVisible();
        await fits(`${path} (Sources)`);
      }
    }

    // Navigation: bottom tab bar on a phone, no sidebar.
    const tabs = page.getByRole("navigation", { name: "Workspace" });
    await expect(tabs).toBeVisible();
    await expect(tabs.getByRole("link")).toHaveCount(5);
    await expect(page.getByRole("complementary", { name: "Workspace navigation" })).toBeHidden();
    const box = await tabs.boundingBox();
    expect(box!.y + box!.height).toBeGreaterThan(844 - 4); // pinned to the bottom edge
  } finally {
    // The Community plan keeps 5 private documents: leave the demo workspace as we found it so reruns work.
    await page.request.delete(`/api/v1/orgs/${ORG}/knowledge/sources/${sourceId}`, { headers: { origin } });
  }
});
