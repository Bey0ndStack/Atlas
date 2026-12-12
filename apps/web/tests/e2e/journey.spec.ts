import { expect, test, type Page } from "@playwright/test";

const shots = process.env.E2E_SCREENSHOTS;
const snap = (page: Page, name: string) =>
  shots ? page.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) : undefined;

/** Reads the newest link for `to` from the dev mailbox, exactly as a developer would. */
async function linkFromMailbox(page: Page, to: string, pathPrefix: string) {
  await page.goto("/dev/mailbox");
  // Newest first: the first card for this recipient that has a matching link.
  const card = page
    .locator(`[data-mail-to="${to}"]`, { has: page.locator(`a[href*="${pathPrefix}"]`) })
    .first();
  const href = await card.locator(`a[href*="${pathPrefix}"]`).first().getAttribute("href");
  expect(href).toBeTruthy();
  return new URL(href!).pathname + new URL(href!).search;
}

test("register → verify → create project → edit → archive → reset password", async ({ page }) => {
  const email = `e2e.${Date.now()}@example.com`;

  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Design smarter/ })).toBeVisible();
  await snap(page, "01-landing");

  // Unauthenticated users are sent to login.
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login\?next=%2Fapp/);

  await page.goto("/register");
  await page.getByLabel("Name").fill("Grace Hopper");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Use at least 10 characters")).toBeVisible();
  await page.getByLabel("Password").fill("compiler-pioneer-1952");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("heading", { name: "Welcome, Grace" })).toBeVisible();
  await expect(page.getByText("Verify your email to create projects")).toBeVisible();
  await snap(page, "02-overview-unverified");
  const workspaceUrl = page.url().split("?")[0]!;

  // Creating a project is blocked until verified.
  await page.goto(`${workspaceUrl}/projects/new`);
  await expect(page.getByText("Verify your email address before creating projects.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Create project" })).toBeDisabled();

  await page.goto(await linkFromMailbox(page, email, "/verify-email"));
  await page.getByRole("button", { name: "Confirm email address" }).click();
  await expect(page.getByText("Email verified")).toBeVisible();

  await page.goto(`${workspaceUrl}/projects/new`);
  await page.getByLabel("Project name").fill("Storefront platform");
  await page
    .getByLabel("Short description")
    .fill("E-commerce on AWS for ~50k users, containers, highly available.");
  await snap(page, "03-new-project");
  await page.getByRole("button", { name: "Create project" }).click();

  await expect(page).toHaveURL(/\/projects\/storefront-platform$/);
  await expect(page.getByRole("heading", { name: /Storefront platform/ })).toBeVisible();
  await expect(page.getByRole("list", { name: "Project progress" })).toBeVisible();
  await expect(page.getByText("created project")).toBeVisible();
  await snap(page, "04-project-workspace");

  // Details and Archive live on the Settings tab; the overview stays a working surface.
  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/projects\/storefront-platform\/settings$/);
  await page.getByLabel("Description").fill("Updated: e-commerce on AWS, ECS-friendly team.");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Project details saved.")).toBeVisible();

  // The history is its own page now, grouped by day.
  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Activity" }).click();
  await expect(page).toHaveURL(/\/projects\/storefront-platform\/activity$/);
  await expect(page.getByText("(description)")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();

  await page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Archive project" }).click();
  await expect(page.getByText("Project archived.")).toBeVisible();
  await page.goto(`${workspaceUrl}/projects?view=archived`);
  await expect(page.getByRole("link", { name: /Storefront platform/ })).toBeVisible();

  await page.goto(workspaceUrl);
  await page
    .getByRole("button", { name: /light mode|dark mode/ })
    .first()
    .click();
  await snap(page, "05-overview-light");

  // Sign out, then reset the password through the emailed link.
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await page.waitForURL(/forgot-password/);
  await page.waitForLoadState("networkidle"); // dev server may compile the route on first visit
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText(/If an account exists/)).toBeVisible();
  await page.goto(await linkFromMailbox(page, email, "/reset-password"));
  await page.getByLabel("New password").fill("new-compiler-pass-2026");
  await page.getByRole("button", { name: "Set new password" }).click();
  await expect(page).toHaveURL(/\/login\?reset=1/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("new-compiler-pass-2026");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back, Grace" })).toBeVisible();
});

test("another user's workspace is a 404, not a leak", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("demo@atlas.local");
  await page.getByLabel("Password").fill(process.env.SEED_DEMO_PASSWORD ?? "Atlas-Demo-Local-2026!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/w\/demo$/);
  await expect(page.getByText("Demo data").first()).toBeVisible();
  await snap(page, "06-demo-overview");

  const res = await page.goto("/w/someone-elses-workspace/projects");
  expect(res?.status()).toBe(404);
  await expect(page.getByText("We couldn’t find that")).toBeVisible();
});
