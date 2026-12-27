import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Your account" })).toBeVisible({ timeout: 45_000 });
  await page.waitForLoadState("networkidle");
}

test.describe("issues", () => {
  test("the Issues page is in the sidebar and keeps its filters in the URL", async ({ page }) => {
    await open(page, "/overview");
    const sidebar = page.locator('[data-slot="sidebar"]');
    await sidebar.getByRole("link", { name: "Issues" }).click();
    await expect(page).toHaveURL(/\/issues$/);
    await expect(page.getByRole("heading", { level: 1, name: "Issues" })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "Issues" })).toHaveAttribute("data-active", "true");

    await page.getByRole("combobox", { name: "Type" }).selectOption("bug");
    await page.getByRole("combobox", { name: "Priority" }).selectOption("none");
    await page.getByRole("button", { name: "Filter" }).click();
    await expect(page).toHaveURL(/\/issues\?type=bug&priority=none$/);
    await expect(page.getByRole("combobox", { name: "Type" })).toHaveValue("bug");

    await page.getByRole("link", { name: "Closed" }).click();
    await expect(page).toHaveURL(/state=closed/);
    await expect(page).toHaveURL(/type=bug/);
    await page.getByRole("link", { name: "Clear" }).click();
    await expect(page).toHaveURL(/\/issues\?state=closed$/);
  });

  test("a project has Issues and Backlog tabs", async ({ page }) => {
    await open(page, "/projects?archived=1");
    const first = page.locator('main a[href^="/projects/"]:not([href="/projects/new"])').first();
    test.skip((await first.count()) === 0, "needs at least one project");
    const href = (await first.getAttribute("href"))!;
    await open(page, `${href}/issues`);
    const tabs = page.getByRole("navigation", { name: "Project" });
    await expect(tabs.getByRole("link", { name: "Issues" })).toHaveAttribute("aria-current", "page");
    await tabs.getByRole("link", { name: "Backlog" }).click();
    await expect(page).toHaveURL(new RegExp(`${href}/backlog$`));
    await expect(tabs.getByRole("link", { name: "Backlog" })).toHaveAttribute("aria-current", "page");
  });
});
