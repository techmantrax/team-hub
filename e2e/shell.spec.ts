import { expect, test, type Page } from "@playwright/test";

/** The shell needs the session, so wait for the header actions before interacting. */
async function open(page: Page, path: string) {
  await page.goto(path);
  // Generous: the first visit to a page on a cold dev server compiles it.
  await expect(page.getByRole("button", { name: "Your account" })).toBeVisible({ timeout: 45_000 });
  // Wait for hydration: keyboard shortcuts and drag handlers attach in the browser.
  await page.waitForLoadState("networkidle");
}

const html = (page: Page) => page.locator("html");

/** Collects uncaught errors and React/Next error logs (hydration mismatches, prerender errors). */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

const PAGES = ["/overview", "/projects", "/issues", "/notifications", "/search?q=test", "/people", "/settings/general", "/settings/integrations", "/settings/synchronization"];

test.describe("workspace shell", () => {
  test("sidebar, breadcrumbs and page heading line up for the current page", async ({ page }) => {
    await open(page, "/overview");
    await expect(page.getByRole("heading", { level: 1, name: "Overview" })).toBeVisible();
    const sidebar = page.locator('[data-slot="sidebar"]');
    await expect(sidebar.getByRole("link", { name: "Overview" })).toHaveAttribute("data-active", "true");
    await expect(page.getByRole("navigation", { name: "breadcrumb" }).getByText("Overview")).toBeVisible();

    await sidebar.getByRole("link", { name: "People" }).click();
    await expect(page).toHaveURL(/\/people$/);
    await expect(page.getByRole("heading", { level: 1, name: "People" })).toBeVisible();
    await expect(sidebar.getByRole("link", { name: "People" })).toHaveAttribute("data-active", "true");
    await expect(page.getByRole("navigation", { name: "breadcrumb" }).getByText("People")).toBeVisible();
  });

  test("the root URL opens the overview", async ({ page }) => {
    await open(page, "/");
    await expect(page).toHaveURL(/\/overview$/);
  });

  test("sidebar collapses to icons with the toggle and ⌘B / Ctrl+B", async ({ page }) => {
    await open(page, "/overview");
    const frame = page.locator('[data-slot="sidebar"][data-state]').first();
    await expect(frame).toHaveAttribute("data-state", "expanded");
    await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
    await expect(frame).toHaveAttribute("data-state", "collapsed");
    await page.keyboard.press("ControlOrMeta+b");
    await expect(frame).toHaveAttribute("data-state", "expanded");
  });
});

test.describe("theme", () => {
  test("follows the system until a theme is picked, and the choice survives a reload", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await open(page, "/overview");
    await expect(html(page)).toHaveClass(/\bdark\b/);

    await page.getByRole("button", { name: "Theme" }).click();
    await page.getByRole("menuitemradio", { name: "Light" }).click();
    await expect(html(page)).not.toHaveClass(/\bdark\b/);

    await page.reload();
    await expect(page.getByRole("button", { name: "Your account" })).toBeVisible();
    await expect(html(page)).not.toHaveClass(/\bdark\b/);

    await page.getByRole("button", { name: "Theme" }).click();
    await page.getByRole("menuitemradio", { name: "System" }).click();
    await expect(html(page)).toHaveClass(/\bdark\b/);
  });

  test("the settings page picker changes the theme too", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await open(page, "/settings/general");
    const picker = page.getByRole("radiogroup", { name: "Theme" });
    await picker.getByRole("radio", { name: "Dark" }).click();
    await expect(html(page)).toHaveClass(/\bdark\b/);
    await expect(picker.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
    await picker.getByRole("radio", { name: "System" }).click();
    await expect(html(page)).not.toHaveClass(/\bdark\b/);
  });
});

test.describe("go to menu", () => {
  test("⌘K / Ctrl+K opens it, and choosing an entry navigates", async ({ page }) => {
    await open(page, "/overview");
    await page.keyboard.press("ControlOrMeta+k");
    const dialog = page.getByRole("dialog", { name: "Go to" });
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder("Go to a screen or project, or search…").fill("integrations");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/settings\/integrations$/);
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("heading", { name: "GitHub" })).toBeVisible();
  });

  test("the header button opens it too", async ({ page }) => {
    await open(page, "/overview");
    await page.getByRole("button", { name: "Go to" }).click();
    await expect(page.getByRole("dialog", { name: "Go to" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Go to" })).toBeHidden();
  });
});

test.describe("new menu", () => {
  test("admins can start a new project from the header", async ({ page }) => {
    await open(page, "/overview");
    await page.getByRole("button", { name: "Create" }).click();
    await page.getByRole("menuitem", { name: "New project" }).click();
    await expect(page).toHaveURL(/\/projects\/new$/);
    await expect(page.getByRole("heading", { level: 1, name: "New project" })).toBeVisible();
  });
});

test.describe("no errors", () => {
  for (const path of PAGES) {
    test(`${path} loads without page or hydration errors`, async ({ page }) => {
      const errors = watchErrors(page);
      await open(page, path);
      await page.waitForLoadState("networkidle");
      expect(errors).toEqual([]);
    });
  }
});

test.describe("small screens", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("pages hydrate without errors on a phone", async ({ page }) => {
    const errors = watchErrors(page);
    for (const path of PAGES) {
      await open(page, path);
      await page.waitForLoadState("networkidle");
    }
    expect(errors).toEqual([]);
  });

  test("the sidebar opens as a sheet and closes after navigating", async ({ page }) => {
    await open(page, "/overview");
    const sheet = page.getByRole("dialog", { name: "Sidebar" });
    await expect(sheet).toBeHidden();
    await page.getByRole("button", { name: "Toggle Sidebar" }).first().click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole("link", { name: "People" }).click();
    await expect(page).toHaveURL(/\/people$/);
    await expect(sheet).toBeHidden();
  });
});

test.describe("routes outside the workspace", () => {
  test("sign-in renders on its own, without the shell", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1, name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
    await expect(page.locator('[data-slot="sidebar"]')).toHaveCount(0);
  });

  test("unknown URLs are a 404", async ({ page }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
  });
});
