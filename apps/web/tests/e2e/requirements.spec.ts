import { expect, test, type Page } from "@playwright/test";

/**
 * E2E-02 (fixture mode): describe the e-commerce system → structured requirements with provenance → answer the
 * clarification questions → approve an inference. Requires the API started with
 * ATLAS_AI_FIXTURES=apps/web/tests/e2e/fixtures/analyst.json (see docs/DEVELOPMENT.md).
 */
const PROMPT =
  "I want to build an e-commerce application on AWS. It should support approximately 50,000 users, be highly available, have reasonable costs, and use containers.";

async function linkFromMailbox(page: Page, to: string, pathPrefix: string) {
  await page.goto("/dev/mailbox");
  const card = page
    .locator(`[data-mail-to="${to}"]`, { has: page.locator(`a[href*="${pathPrefix}"]`) })
    .first();
  const href = await card.locator(`a[href*="${pathPrefix}"]`).first().getAttribute("href");
  return new URL(href!).pathname + new URL(href!).search;
}

const row = (page: Page, path: string) => page.locator(`[data-path="${path}"]`);

test("describe a system, answer questions, approve an inference (E2E-02)", async ({ page }) => {
  const email = `req.${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Name").fill("Rhea Requirements");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("requirements-first-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: /Welcome/ })).toBeVisible();
  const workspace = page.url().split("?")[0]!;
  await page.goto(await linkFromMailbox(page, email, "/verify-email"));
  await page.getByRole("button", { name: "Confirm email address" }).click();
  await expect(page.getByText("Email verified")).toBeVisible();

  await page.goto(`${workspace}/projects/new`);
  await page.getByLabel("Project name").fill("Shop on AWS");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Shop on AWS" })).toBeVisible();
  await expect(page.getByText("0 of 8 critical requirements confirmed")).toBeVisible();

  await page.getByLabel("Message").fill(PROMPT);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/I understood an e-commerce web application/)).toBeVisible();

  await expect(row(page, "traffic.expectedUsers")).toContainText("50,000");
  await expect(row(page, "traffic.expectedUsers")).toContainText("you said");
  await expect(row(page, "data.stores")).toContainText("inferred · review");
  await expect(row(page, "data.stores")).toContainText("Orders, carts and inventory are relational data.");
  await expect(row(page, "cloud.regions")).toContainText("unknown");
  await expect(page.getByText("Which AWS region should host the store")).toBeVisible();
  await expect(page.getByText("5 of 8 critical requirements confirmed")).toBeVisible();

  await page.getByRole("button", { name: "Approve Data stores" }).click();
  await expect(row(page, "data.stores")).toContainText("approved");

  await page
    .getByLabel("Message")
    .fill("Host it in eu-west-1. We keep confidential customer data and run a public storefront.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/critical requirements are now complete/)).toBeVisible();
  await expect(page.getByText("8 of 8 critical requirements confirmed · 100%")).toBeVisible();
  await expect(row(page, "cloud.regions")).toContainText("eu-west-1");

  // Persistence (AI-08): reload keeps the conversation and the revision.
  await page.reload();
  await expect(page.getByText(/I understood an e-commerce web application/)).toBeVisible();
  await expect(page.getByText("rev 3", { exact: true })).toBeVisible(); // 1 AI turn, 2 approval, 3 AI turn
  await expect(page.getByRole("list", { name: "Project progress" })).toContainText("current · 100%");
});
