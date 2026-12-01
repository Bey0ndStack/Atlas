import { expect, test, type Page } from "@playwright/test";

/**
 * M5 journeys against the real API (no AI provider, local embeddings, in-process ingestion worker):
 * findings filters + navigation to the canvas, the rule registry (search, detail, disable with a reason, enable),
 * the stale-findings banner after a rule setting change (VAL-08),
 * a private knowledge source added, indexed by the worker and retrieved with its citation metadata, and the
 * same screens in the light theme.
 */
async function signUpWithProject(page: Page, name: string) {
  const email = `m5.${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("ruleskeeper-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: /Welcome/ })).toBeVisible();
  const workspace = page.url().split("?")[0]!;
  await page.goto("/dev/mailbox");
  const href = await page
    .locator(`[data-mail-to="${email}"] a[href*="/verify-email"]`)
    .first()
    .getAttribute("href");
  await page.goto(new URL(href!).pathname + new URL(href!).search);
  await page.getByRole("button", { name: "Confirm email address" }).click();
  await expect(page.getByText("Email verified")).toBeVisible();
  await page.goto(`${workspace}/projects/new`);
  await page.getByLabel("Project name").fill("Validated shop");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: "Validated shop" })).toBeVisible();
  return { workspace, project: page.url() };
}

test("findings, public-DB fix on the canvas, rules, knowledge base and light theme (VAL-02…09, E2E-04, RAG-01…05)", async ({
  page,
}) => {
  // The longest journey (findings, rules, staleness, knowledge, light theme); the dev server compiles each route once.
  test.setTimeout(180_000);
  const { workspace, project } = await signUpWithProject(page, "Rae Rules");

  // An imported diagram gives a real architecture with deterministic findings.
  await page.goto(`${project}/design`);
  await page.getByTestId("drawio-input").setInputFiles("tests/e2e/fixtures/shop.drawio");
  await expect(page.getByTestId("node-orders_db")).toBeVisible();
  await page.getByRole("button", { name: "Close import summary" }).click();

  // Findings page: severity chips and the blocking filter narrow the list; nothing is modified.
  await page.goto(`${project}/findings`);
  const list = page.getByRole("list", { name: "Findings" });
  await expect(list).toBeVisible();
  const total = await list.locator(":scope > li").count();
  expect(total).toBeGreaterThan(1);
  await page.getByLabel("Blocking").selectOption("blocking");
  const blocking = await list.locator(":scope > li").count();
  expect(blocking).toBeGreaterThan(0);
  expect(blocking).toBeLessThanOrEqual(total);
  await expect(list.locator(":scope > li").filter({ hasText: "Non-blocking" })).toHaveCount(0);
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(list.locator(":scope > li")).toHaveCount(total);
  await page.getByPlaceholder("Search message or evidence…").fill("zzz-no-match");
  await expect(page.getByText("No findings match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();

  // Evidence, remediation and a resource link that opens the canvas focused on that resource.
  const dbFinding = list
    .locator(":scope > li")
    .filter({ hasText: /orders|database|RDS/i })
    .first();
  await dbFinding.getByRole("button").first().click();
  await expect(dbFinding.getByText("Evidence")).toBeVisible();
  await expect(dbFinding.getByText("Remediation")).toBeVisible();
  await dbFinding
    .getByRole("link")
    .filter({ hasText: /orders/i })
    .first()
    .click();
  await expect(page).toHaveURL(/design\?.*focus=orders_db/);
  await expect(page.getByRole("complementary", { name: "Inspector" }).getByLabel("Name")).toHaveValue(
    /orders/i,
  );

  // E2E-04: making the database public raises SEC-001 on the canvas; fixing it on the canvas clears it.
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  const publicProp = inspector.locator("#prop-orders_db-publicly_accessible");
  await publicProp.selectOption("true");
  await expect(inspector).toContainText("SEC-001");
  await expect(page.getByTestId("node-orders_db")).toBeVisible();
  await publicProp.selectOption("false");
  await expect(inspector).not.toContainText("SEC-001");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Unsaved changes (local)")).toHaveCount(0);
  await page.goto(`${project}/findings`);
  await expect(page.getByRole("list", { name: "Findings" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Findings" })).not.toContainText("SEC-001");
  await expect(page.getByRole("list", { name: "Findings" })).not.toContainText(
    "publicly_accessible is unknown",
  );

  // Rule registry: search, details, disable with an audited reason, enable again.
  await page.goto(`${workspace}/rules`);
  await expect(page.getByRole("heading", { name: "Rule registry" })).toBeVisible();
  await page.getByPlaceholder("Search rules…").fill("SEC-007");
  await page.getByRole("button", { name: /SEC-007/ }).click();
  const detail = page.getByRole("complementary", { name: "Rule details" });
  await expect(detail).toContainText("Enabled in this workspace");
  await expect(detail.getByRole("link").first()).toHaveAttribute("href", /^https:\/\//);
  const disable = detail.getByRole("button", { name: "Disable rule" });
  await expect(disable).toBeDisabled();
  await detail
    .getByLabel(/Why disable it/)
    .fill("Listener TLS is terminated at CloudFront in this workspace.");
  await disable.click();
  await expect(detail).toContainText("Disabled in this workspace");
  await expect(detail).toContainText("terminated at CloudFront");
  await detail.getByRole("button", { name: "Enable rule" }).click();
  await expect(detail).toContainText("Enabled in this workspace");
  await page.getByPlaceholder("Search rules…").fill("ARCH-001");
  await page.getByRole("button", { name: /ARCH-001/ }).click();
  await expect(detail).toContainText("always on");

  // VAL-08: disabling a rule that fired when the version was saved flags the stored findings as stale; enabling it
  // again clears the flag. NET-006 (private egress) fires on the imported diagram and can be disabled.
  const staleBanner = page.getByText("Findings changed since this version was saved");
  await page.goto(`${project}/findings`);
  await expect(page.getByRole("list", { name: "Findings" })).toContainText("NET-006");
  await expect(staleBanner).toHaveCount(0);
  await page.goto(`${workspace}/rules`);
  await page.getByPlaceholder("Search rules…").fill("NET-006");
  await page.getByRole("button", { name: /NET-006/ }).click();
  await detail.getByLabel(/Why disable it/).fill("Egress is routed through the shared inspection VPC.");
  await detail.getByRole("button", { name: "Disable rule" }).click();
  await expect(detail).toContainText("Disabled in this workspace");
  await page.goto(`${project}/findings`);
  await expect(staleBanner).toBeVisible();
  await expect(page.getByRole("list", { name: "Findings" })).not.toContainText("NET-006");
  await page.goto(`${workspace}/rules`);
  await page.getByPlaceholder("Search rules…").fill("NET-006");
  await page.getByRole("button", { name: /NET-006/ }).click();
  await detail.getByRole("button", { name: "Enable rule" }).click();
  await expect(detail).toContainText("Enabled in this workspace");
  await page.goto(`${project}/findings`);
  await expect(page.getByRole("list", { name: "Findings" })).toContainText("NET-006");
  await expect(staleBanner).toHaveCount(0);

  // Knowledge base: a private document is indexed by the worker and retrieved with source metadata.
  await page.goto(`${workspace}/knowledge`);
  await expect(page.getByRole("heading", { name: "Knowledge base" })).toBeVisible();
  await expect(page.getByText("local lexical baseline, not semantic")).toBeVisible();
  await page.getByRole("button", { name: "Add a private document" }).click();
  await page.getByLabel("Name").fill("Payments runbook");
  await page
    .getByLabel(/Markdown or plain text/)
    .fill(
      "# Quartzline failover\n\nThe quartzline payments ledger fails over to the standby cluster in eu-central-1 within five minutes.",
    );
  await page.getByRole("button", { name: "Add and index" }).click();
  const row = page.getByRole("row").filter({ hasText: "Payments runbook" });
  await expect(row).toContainText("Indexed", { timeout: 30_000 });
  await expect(row).toContainText(/private/i);
  // #115: the workspace's private document usage against its plan limit (Community: 10).
  await expect(page.getByText("1 of 10 on your plan")).toBeVisible();
  await page.getByPlaceholder(/RDS database/).fill("quartzline payments ledger failover");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  const hits = page.getByRole("list", { name: "Retrieved passages" });
  await expect(hits.locator(":scope > li").first()).toContainText("Quartzline failover");
  await expect(hits.locator(":scope > li").first()).toContainText("private");

  // Light theme: the same screens render with the light tokens.
  const toggle = page.getByRole("button", { name: "Switch to light mode" });
  if (await toggle.count()) await toggle.first().click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).not.toBe("rgb(5, 5, 5)");
  await page.goto(`${project}/findings`);
  await expect(page.getByRole("list", { name: "Findings" })).toBeVisible();
  await page.getByRole("button", { name: "Switch to dark mode" }).first().click();
  await expect(page.locator("html")).toHaveClass(/dark/);
});
