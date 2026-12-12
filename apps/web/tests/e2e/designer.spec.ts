import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { choose, optionLabels } from "./select";

/**
 * M4 designer journey (VIS-01…05) without any AI provider: import a draw.io diagram, edit on the canvas with
 * undo/redo, save as a new version, reload, export PNG/SVG, and restore an earlier version.
 */
async function signUpWithProject(page: Page, name: string) {
  const email = `designer.${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill("designer-first-1");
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
  await page.getByLabel("Project name").fill("Imported shop");
  await page.getByRole("button", { name: "Create project" }).click();
  // The first request to the project page compiles it in the dev server, which can exceed the default 15 s on CI.
  await expect(page.getByRole("heading", { name: "Imported shop" })).toBeVisible({ timeout: 60_000 });
  return page.url();
}

const node = (page: Page, id: string) => page.getByTestId(`node-${id}`);
const blockingCount = async (page: Page) =>
  Number(
    (await page
      .getByRole("toolbar", { name: "Designer" })
      .getByText(/\d+ blocking/)
      .textContent())!.match(/\d+/)![0],
  );

test("import, edit, undo/redo, save, reload, export and restore (VIS-01…05)", async ({ page }) => {
  const projectUrl = await signUpWithProject(page, "Dana Designer");
  await page.getByRole("link", { name: "Designer" }).click();
  await expect(page.getByText("Nothing to design yet")).toBeVisible();

  // draw.io import: supported shapes become resources; unknown items are kept for review.
  await page.getByTestId("drawio-input").setInputFiles("tests/e2e/fixtures/shop.drawio");
  const summary = page.getByRole("region", { name: "Import summary" });
  await expect(summary).toContainText("Recognized resources 7");
  await expect(summary).toContainText("CDN (cloudfront)");
  await expect(summary).toContainText("Unresolved properties");
  await expect(summary).toContainText("not imported");
  for (const id of [
    "shop_vpc",
    "public_subnet",
    "private_subnet",
    "web_alb",
    "storefront_service",
    "orders_db",
    "assets",
  ])
    await expect(node(page, id)).toBeVisible();
  await expect(page.getByTestId("az-eu-west-1a")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Imported: Shop on AWS v1/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Close import summary" }).click();

  // Palette add + undo/redo are local until saved.
  await page.getByRole("button", { name: "Add S3 bucket" }).click();
  await expect(node(page, "s3_bucket_1")).toBeVisible();
  await expect(page.getByText("Unsaved changes (local)")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(node(page, "s3_bucket_1")).toHaveCount(0);
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(node(page, "s3_bucket_1")).toBeVisible();

  // Inspector: user values become "set by you"; unknowns stay unknown; findings update.
  const before = await blockingCount(page);
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await expect(inspector.getByLabel("Name")).toHaveValue("S3 bucket 1");
  await choose(page, inspector.locator("#prop-s3_bucket_1-versioning"), "true");
  await expect(inspector.locator("form").filter({ hasText: "versioning" })).toContainText("set by you");
  await expect(inspector.locator("form").filter({ hasText: "encryption" })).toContainText("unknown");
  await expect.poll(() => blockingCount(page)).toBe(before - 1);

  // Only catalog-valid connection types are offered.
  const connectTo = inspector.getByRole("combobox", { name: "Connect to" });
  const connectionType = inspector.getByRole("combobox", { name: "Connection type" });
  await choose(page, connectTo, "Orders DB (RDS PostgreSQL)");
  expect(await optionLabels(page, connectionType)).toEqual(["depends on"]);
  await choose(page, connectTo, "Storefront service (ECS service)");
  expect(await optionLabels(page, connectionType)).toEqual(["depends on"]);

  // Canvas connect: an unambiguous typed connection is added directly; otherwise only allowed types are offered.
  async function drag(fromId: string, toId: string) {
    await page.locator(".react-flow__controls-fitview").click();
    await page.getByTestId("canvas").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await node(page, fromId).hover();
    const a = (await node(page, fromId).locator(".react-flow__handle-bottom").boundingBox())!;
    const b = (await node(page, toId).locator(".react-flow__handle-top").boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await page.mouse.up();
  }
  await drag("storefront_service", "s3_bucket_1");
  await node(page, "s3_bucket_1").click();
  await expect(page.getByRole("complementary", { name: "Inspector" })).toContainText("connects to");
  await drag("orders_db", "web_alb");
  const chooser = page.getByRole("dialog", { name: "Choose connection type" });
  await expect(chooser.getByRole("button", { name: /routes to|connects to/ })).toHaveCount(0);
  await expect(chooser.getByRole("button", { name: "depends on" })).toBeVisible();
  await chooser.getByRole("button", { name: "Cancel" }).click();
  await expect(chooser).toHaveCount(0);

  // Save → a new immutable version; reload restores it from the database.
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved as v2. v1 is unchanged.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /v2/ })).toBeVisible();
  await expect(page).toHaveURL(/[?&]v=2/);
  await page.reload();
  await expect(node(page, "s3_bucket_1")).toBeVisible();
  await node(page, "s3_bucket_1").click();
  await expect(
    page.getByRole("complementary", { name: "Inspector" }).locator("#prop-s3_bucket_1-versioning"),
  ).toContainText("true"); // the themed Select shows the chosen option as its text
  await expect(page.getByRole("complementary", { name: "Inspector" })).toContainText("connects to");

  // Export: real files.
  const [png] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "PNG" }).click(),
  ]);
  const pngBytes = readFileSync((await png.path())!);
  expect(png.suggestedFilename()).toMatch(/-v2\.png$/);
  expect(pngBytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  expect(pngBytes.length).toBeGreaterThan(5000);
  const [svg] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "SVG" }).click(),
  ]);
  const svgText = readFileSync((await svg.path())!, "utf8");
  expect(svgText).toMatch(/<svg[\s\S]*Orders DB/);

  // Restore v1 as a new version; history keeps every version.
  await page.getByRole("button", { name: "History" }).click();
  await page.getByRole("button", { name: "Restore v1" }).click();
  await expect(page.getByText("Restored v1's content as v3. History is unchanged.")).toBeVisible();
  await expect(node(page, "s3_bucket_1")).toHaveCount(0);
  const history = page.getByRole("complementary", { name: "Version history" });
  await expect(history.getByText(/^v\d$/)).toHaveText(["v3", "v2", "v1"]);
  await expect(history).toContainText("restored from v1");
  await history.getByRole("button", { name: "Compare v2 with v3" }).click();
  await expect(history.getByLabel("Comparison")).toContainText("− S3 bucket 1");

  // Decision log records the import, edit and restore.
  await page.goto(`${projectUrl}/decisions`);
  await expect(page.getByText("imported a draw.io diagram")).toBeVisible();
  await expect(page.getByText("restored an earlier version")).toBeVisible();
});
