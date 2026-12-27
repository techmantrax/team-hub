import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Your account" })).toBeVisible({ timeout: 45_000 });
  await page.waitForLoadState("networkidle");
}

test.describe("members and access", () => {
  test("an admin invites someone by GitHub username and can revoke it", async ({ page }) => {
    const login = `e2e-invite-${Date.now().toString(36)}`;
    await open(page, "/settings/members");
    await expect(page.getByRole("heading", { name: "Invite someone" })).toBeVisible();
    await page.getByLabel("GitHub username").fill(login);
    await page.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(page.getByText(`Invited ${login}`)).toBeVisible({ timeout: 30_000 });
    const row = page.getByRole("row").filter({ hasText: `@${login}` });
    await expect(row).toBeVisible();

    // The same username can't be invited twice.
    await page.getByLabel("GitHub username").fill(login.toUpperCase());
    await page.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(page.getByText(`${login.toUpperCase()} is already invited.`)).toBeVisible();

    await row.getByRole("button", { name: "Revoke" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Revoke" }).click();
    await expect(page.getByRole("row").filter({ hasText: `@${login}` })).toHaveCount(0, { timeout: 30_000 });
  });

  test("bad usernames are refused before anything is saved", async ({ page }) => {
    await open(page, "/settings/members");
    await page.getByLabel("GitHub username").fill("-not-valid-");
    await page.getByRole("button", { name: "Invite", exact: true }).click();
    await expect(page.getByText("That isn't a valid GitHub username.")).toBeVisible();
  });

  test("the People page is a read-only directory with a link to manage members", async ({ page }) => {
    await open(page, "/people");
    await expect(page.getByRole("combobox")).toHaveCount(0);
    await page.getByRole("link", { name: "Manage members" }).click();
    await expect(page).toHaveURL(/\/settings\/members$/);
  });

  test("the old sign-in address moves to /login, and access denied explains what to do", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await page.goto("/login?error=NOT_ALLOWED");
    await expect(page).toHaveURL(/\/access-denied$/);
    await expect(page.getByRole("heading", { name: "Your GitHub account doesn't have access" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/login");
  });
});
