import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Your account" })).toBeVisible({ timeout: 45_000 });
  await page.waitForLoadState("networkidle");
}

test.describe("notifications", () => {
  test("the header bell opens Notifications, with Unread and All tabs", async ({ page }) => {
    await open(page, "/overview");
    await page.locator('header a[href="/notifications"]').click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole("heading", { level: 1, name: "Notifications" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "breadcrumb" }).getByText("Notifications")).toBeVisible();
    await page.getByRole("navigation", { name: "Which notifications" }).getByRole("link", { name: "All" }).click();
    await expect(page).toHaveURL(/show=all/);
    await page.getByRole("button", { name: "Mark all as read" }).click();
    await expect(page.locator('header a[href="/notifications"]')).toHaveAttribute("aria-label", "Notifications");
  });

  test("Overview shows recent activity", async ({ page }) => {
    await open(page, "/overview");
    await expect(page.getByRole("heading", { name: "Recent activity" })).toBeVisible();
  });
});
