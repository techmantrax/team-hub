import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Your account" })).toBeVisible({ timeout: 45_000 });
  await page.waitForLoadState("networkidle");
}

test.describe("search", () => {
  test("the Go to menu offers to search everything for what was typed", async ({ page }) => {
    await open(page, "/overview");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByPlaceholder("Go to a screen or project, or search…").fill("release notes");
    await page.getByRole("option", { name: /Search everything for/ }).click();
    await expect(page).toHaveURL(/\/search\?q=release(\+|%20)notes$/);
    await expect(page.getByRole("heading", { level: 1, name: "Search" })).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Search" })).toHaveValue("release notes");
  });

  test("the search form and type tabs keep the query in the URL", async ({ page }) => {
    await open(page, "/search");
    await page.getByRole("searchbox", { name: "Search" }).fill("test");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page).toHaveURL(/\/search\?q=test$/);
    await page.getByRole("navigation", { name: "Result type" }).getByRole("link", { name: /^Wiki/ }).click();
    await expect(page).toHaveURL(/q=test&type=wiki/);
  });
});
