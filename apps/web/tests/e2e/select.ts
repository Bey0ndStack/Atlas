import { expect, type Locator, type Page } from "@playwright/test";

/** Pick an option in Atlas's themed Select (ARIA select-only combobox). The menu renders in a portal on <body>. */
export async function choose(page: Page, trigger: Locator, option: string | RegExp) {
  await trigger.click();
  await page.getByRole("option", { name: option, exact: typeof option === "string" }).click();
  await expect(page.getByRole("listbox")).toHaveCount(0);
}

/** The labels of every option a Select offers, read by opening it and closing it again with Escape. */
export async function optionLabels(page: Page, trigger: Locator): Promise<string[]> {
  await trigger.click();
  const labels = await page.getByRole("option").allInnerTexts();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  return labels.map((l) => l.trim());
}
