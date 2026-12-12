import { expect, test, type Page } from "@playwright/test";

/**
 * E2E-02/E2E-03 (fixture mode): describe the e-commerce system → structured requirements with provenance → answer
 * the clarification questions → approve an inference → approve requirements → compare alternatives → select →
 * resolve unknown values → approve values → approve the architecture. The fixture file is consumed in order. Requires the API started with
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

test("describe a system, then choose and approve an architecture (E2E-02, E2E-03)", async ({ page }) => {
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
  await expect(page.getByRole("heading", { name: "Shop on AWS" })).toBeVisible({ timeout: 45_000 }); // a cold dev-server compile of the project route
  await expect(page.getByText("0 of 8 critical requirements confirmed")).toBeVisible();

  await page.getByLabel("Message").fill(PROMPT);
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(/I understood an e-commerce web application/)).toBeVisible();

  await expect(row(page, "traffic.expectedUsers")).toContainText("50,000");
  await expect(row(page, "traffic.expectedUsers")).toContainText("you said");
  await expect(row(page, "data.stores")).toContainText("inferred – review");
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
  await expect(page.getByText("8 of 8 critical requirements confirmed – 100%")).toBeVisible();
  await expect(row(page, "cloud.regions")).toContainText("eu-west-1");

  // Persistence (AI-08): reload keeps the conversation and the revision.
  await page.reload();
  await expect(page.getByText(/I understood an e-commerce web application/)).toBeVisible();
  await expect(page.getByText("rev 3", { exact: true })).toBeVisible(); // 1 AI turn, 2 approval, 3 AI turn
  await expect(page.getByRole("list", { name: "Project progress" })).toContainText("current – 100%");

  // Alternatives (E2E-03).
  await page.getByRole("link", { name: /Continue to architecture/ }).click();
  await page.getByRole("button", { name: "Approve revision 3" }).click();
  await page.getByRole("button", { name: "Generate alternatives" }).click();
  const fargate = page.getByRole("article", { name: "ECS on Fargate behind an ALB" });
  await expect(fargate).toBeVisible();
  await expect(fargate).toContainText("AI pick");
  await expect(fargate).toContainText("No container hosts to patch");
  await expect(page.getByRole("article", { name: /Kubernetes/ })).toHaveCount(0);
  await expect(page.getByText(/narrative fixture – fixture-1/)).toBeVisible();

  // Explainable scores: expand a dimension to see the rules.
  await page.getByRole("button", { name: "Operational simplicity" }).click();
  await expect(page.getByText(/BASE-ecs_fargate/).first()).toBeVisible();

  // Reject needs a reason; the rejected alternative stays visible as rejected.
  const ec2 = page.getByRole("article", { name: "Docker on EC2 Auto Scaling behind an ALB" });
  await ec2.getByRole("button", { name: "Reject" }).click();
  await ec2.getByLabel(/Reason for rejecting/).fill("We do not want to patch AMIs.");
  await ec2.getByRole("button", { name: "Reject" }).click();
  await expect(ec2).toContainText("rejected");

  await fargate.getByRole("button", { name: "Select" }).click();
  await expect(fargate).toContainText("selected");
  await expect(page.getByRole("button", { name: "Approve for Terraform" })).toBeDisabled();

  // Values only the user can provide are never guessed.
  await page.getByLabel(/container_image/).fill("123456789012.dkr.ecr.eu-west-1.amazonaws.com/shop:1.0.0");
  await page.getByLabel(/container_port/).fill("8080");
  await page.getByRole("button", { name: "Save as new version" }).click();
  await expect(page.getByRole("heading", { name: /Working architecture v3/ })).toBeVisible();
  await page.getByRole("button", { name: "Approve all" }).click();
  await expect(page.getByRole("heading", { name: /Working architecture v4/ })).toBeVisible();
  await page.getByRole("button", { name: "Approve for Terraform" }).click();
  await expect(page.getByText("Approved for Terraform generation")).toBeVisible();

  // Edit on the canvas: a new version; the earlier approval is flagged stale until the new one is approved.
  await page.getByRole("link", { name: "Open in the designer" }).click();
  await expect(page.getByTestId("node-web_alb")).toBeVisible();
  await page.getByTestId("node-web_alb").click();
  const inspector = page.getByRole("complementary", { name: "Inspector" });
  await inspector.getByLabel("Name").fill("Edge ALB");
  await inspector.getByLabel("Name").press("Enter");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved as v5. v4 is unchanged.")).toBeVisible();
  await expect(page.getByText("Approval of v4 is out of date")).toBeVisible();

  // M5.1: the overview says the approval needs review; it never shows Terraform as current or done.
  const projectUrl = page.url().split("/design")[0]!;
  await page.goto(projectUrl);
  const progress = page.getByRole("list", { name: "Project progress" });
  await expect(page.getByRole("heading", { name: "Architecture approved – review needed" })).toBeVisible();
  await expect(page.getByText(/v5 has changes that are not approved/)).toBeVisible();
  await expect(progress.locator('[data-state="unavailable"]')).toHaveCount(2);
  await page.goto(`${projectUrl}/design`);
  await expect(page.getByTestId("node-web_alb")).toBeVisible();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("v5 approved for Terraform generation.")).toBeVisible();
  await expect(page.getByText("Approval of v4 is out of date")).toHaveCount(0);

  // Decision log keeps the rationale.
  await page.getByRole("link", { name: "Decisions" }).click();
  await expect(page.getByText("We do not want to patch AMIs.")).toBeVisible();
  await expect(page.getByText("approved the architecture for Terraform")).toHaveCount(2);

  // M5.1: after approval the overview shows a truthful terminal state. Architecture validation is complete;
  // Terraform stages are not available and nothing claims Terraform was generated or validated.
  await page.goto(projectUrl);
  await expect(page.getByRole("heading", { name: "Architecture approved", exact: true })).toBeVisible();
  await expect(page.getByText(/Version v5 passed Atlas's deterministic architecture rules/)).toBeVisible();
  await expect(page.getByText(/generated code has not been validated or planned yet/)).toBeVisible();
  await expect(progress.locator('[data-state="done"]')).toHaveCount(4);
  await expect(progress.locator('[data-state="active"]')).toHaveCount(0);
  await expect(progress.locator('[data-state="unavailable"]')).toHaveCount(2);
  await expect(progress.locator('[data-state="unavailable"]').first()).toContainText("Terraform");
  await expect(progress.locator('[data-state="unavailable"]').first()).toContainText("generator only");
  await expect(progress.locator('[data-state="done"]').last()).toContainText("Architecture validation");
  await expect(progress.locator('[data-state="done"]').last()).toContainText("approved");
  await expect(page.getByText("Current stage – Terraform")).toHaveCount(0);
  await expect(page.getByText(/TFLint|Checkov/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open the approved architecture" })).toBeVisible();

  // The project list uses the same truthful label.
  await page.goto(`${workspace}/projects`);
  await expect(
    page.getByRole("list", { name: "Projects" }).getByRole("listitem").filter({ hasText: "Shop on AWS" }),
  ).toContainText("Architecture approved");

  // Landing page: what works today is listed; generated Terraform is described as not validated.
  await page.goto("/");
  await expect(
    page.getByText("Visual designer with versions, compare, restore and draw.io import"),
  ).toBeVisible();
  await expect(page.getByText(/live provider tests not yet run/)).toBeVisible();
  await expect(page.getByText(/keyword-based retrieval, not semantic/)).toBeVisible();
  await expect(
    page.getByText(/Terraform comes from typed templates, not free-form model output, and is checked/),
  ).toHaveCount(0);
  // The landing lifecycle says what exists (generation for supported kinds) and what does not (validation, plan).
  await expect(
    page
      .getByText(
        "Terraform for the supported AWS resource kinds can be generated from an approved architecture in the Terraform tab. The code is not validated or planned yet.",
      )
      .first(),
  ).toBeVisible();
});
