import { expect, test, type Page } from "@playwright/test";

/**
 * The full flow on demo GitHub data (DEMO_MODE=true). Skipped when demo mode is off.
 * Loads the demo workspace if it isn't loaded, and leaves it loaded.
 */

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("button", { name: "Your account" })).toBeVisible({ timeout: 45_000 });
  // Wait for hydration: keyboard shortcuts and drag handlers attach in the browser.
  await page.waitForLoadState("networkidle");
}

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await open(page, "/overview");
  test.skip((await page.getByRole("link", { name: "Demo data" }).count()) === 0, "demo mode is off");
});

test("the demo workspace loads from Settings → Integrations", async ({ page }) => {
  await open(page, "/settings/integrations");
  const load = page.getByRole("button", { name: "Load demo workspace" });
  if (await load.count()) {
    await load.click();
    await expect(page.getByText(/Loaded 2 demo projects/)).toBeVisible({ timeout: 60_000 });
  }
  await expect(page.getByText("Demo workspace loaded")).toBeVisible();
  const sidebar = page.locator('[data-slot="sidebar"]');
  await expect(sidebar.getByRole("link", { name: "Website" })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Data platform" })).toBeVisible();
});

test("switching project tabs keeps the header and reloads only the content", async ({ page }) => {
  await open(page, "/projects/website");
  const header = page.getByRole("navigation", { name: "Project" });
  await header.evaluate((el) => el.setAttribute("data-test-mark", "kept"));
  for (const tab of ["Board", "Who's on what", "Documents", "Wiki", "Overview"]) {
    await header.getByRole("link", { name: tab }).click();
    await expect(header.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "page");
  }
  // Same DOM node all along: the layout was not re-rendered.
  await expect(page.locator('[data-test-mark="kept"]')).toHaveCount(1);
});

test("a dragged card is saved to (demo) GitHub and survives a reload", async ({ page }) => {
  await open(page, "/projects/website/board");
  const todo = page.getByRole("region", { name: "To do" });
  const review = page.getByRole("region", { name: "Review" });
  const title = "Rate-limit the contact form";
  // Start from To do whatever an earlier run left behind.
  const inReview = review.getByRole("listitem").filter({ hasText: title });
  if (await inReview.count()) {
    await inReview.getByRole("button", { name: /^Move #/ }).click();
    await page.getByRole("menuitemradio", { name: "To do" }).click();
    await expect(todo.getByText(title)).toBeVisible();
    await expect(page.getByLabel("Saving to GitHub")).toHaveCount(0, { timeout: 30_000 });
  }

  const card = todo.getByRole("listitem").filter({ hasText: title });
  const from = (await card.boundingBox())!;
  const to = (await review.boundingBox())!;
  await page.mouse.move(from.x + 40, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 60, from.y + 30, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + 120, { steps: 12 });
  await page.mouse.up();
  await expect(review.getByText(title)).toBeVisible();
  // The card moves at once; wait until GitHub has confirmed before reloading.
  await expect(page.getByLabel("Saving to GitHub")).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByText(/Couldn't move/)).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("region", { name: "Review" }).getByText(title)).toBeVisible({ timeout: 30_000 });

  // Put it back with the keyboard-friendly menu.
  const moved = page.getByRole("region", { name: "Review" }).getByRole("listitem").filter({ hasText: title });
  await moved.getByRole("button", { name: /^Move #/ }).click();
  await page.getByRole("menuitemradio", { name: "To do" }).click();
  await expect(page.getByRole("region", { name: "To do" }).getByText(title)).toBeVisible();
  await expect(page.getByLabel("Saving to GitHub")).toHaveCount(0, { timeout: 30_000 });
});

test("project pages with data load without page or hydration errors", async ({ page }) => {
  test.setTimeout(120_000); // ten pages, each compiled on first visit by the dev server
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  for (const path of [
    "/overview",
    "/projects",
    "/people",
    "/projects/website",
    "/projects/website/board",
    "/projects/website/people",
    "/projects/website/docs",
    "/projects/website/wiki",
    "/projects/new",
  ]) {
    await open(page, path);
    await page.waitForLoadState("networkidle");
  }
  await open(page, "/projects/website/board");
  await page.getByRole("region", { name: "To do" }).getByRole("link").first().click();
  await expect(page).toHaveURL(/\/issues\//);
  await expect(page.getByRole("navigation", { name: "Project" }).getByRole("link", { name: "Board" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  expect(errors).toEqual([]);
});
