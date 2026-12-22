import type { Page } from "@playwright/test";
import { expect, shellUser, test } from "./fixtures";

// H12/H36, docs/ui-standard.md §1
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/me", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(shellUser) }),
  );
  await page.goto("/design-system");
  const cookies = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  if (await cookies.isVisible()) await cookies.locator("button").first().click();
  await expect(page.getByRole("heading", { name: "Design system" })).toBeVisible();
});

const views = (page: Page) => page.getByRole("navigation", { name: "Design system" });

/** Below lg the entries fold behind "Browse" and close on every pick. */
async function browse(page: Page) {
  const toggle = page.getByRole("button", { name: "Browse" });
  if ((await toggle.isVisible()) && (await toggle.getAttribute("aria-expanded")) !== "true")
    await toggle.click();
}

test("every template view is a link and none overflows the viewport", async ({ page }) => {
  for (const name of [
    "Index",
    "Record",
    "Inbox",
    "Settings",
    "Dashboard",
    "Live console",
    "Colour",
    "Button",
    "Modal",
    "Toast",
  ]) {
    await browse(page);
    await views(page).getByRole("link", { name, exact: true }).click();
    await browse(page);
    await expect(views(page).getByRole("link", { name, exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
});

test("the sidebar filters entries and the open page lists its sections", async ({ page }) => {
  await page.goto("/design-system?view=button");
  // The section list only exists from xl.
  if ((page.viewportSize()?.width ?? 0) >= 1280)
    await expect(
      page.getByRole("navigation", { name: "On this page" }).getByRole("link"),
    ).not.toHaveCount(0);
  await browse(page);
  await page.getByRole("searchbox", { name: "Search" }).fill("switch");
  await expect(views(page).getByRole("link")).toHaveText(["Switch"]);
});

test("the index searches its table and offers a way back from no results", async ({ page }) => {
  await page.goto("/design-system?view=index");
  const specimen = page.locator('[data-specimen="index"]');
  await specimen.getByRole("searchbox").fill("Grace");
  await expect(specimen).toContainText("Grace Hopper");
  await expect(specimen).not.toContainText("Ada Lovelace");
  await specimen.getByRole("searchbox").fill("nobody here");
  await specimen.getByRole("button", { name: "Clear filters" }).click();
  await expect(specimen).toContainText("Ada Lovelace");
  await page.screenshot({
    path: `artifacts/surfaces/list-${test.info().project.name}.png`,
    fullPage: true,
    style: "nextjs-portal { visibility: hidden }",
  });
});

test("settings show the save bar only with changes and keep input after a failed save", async ({
  page,
}) => {
  await page.goto("/design-system?view=settings");
  const specimen = page.locator('[data-specimen="settings"]');
  const save = page.getByRole("button", { name: "Save changes", exact: true });
  await expect(save).toHaveCount(0);
  await specimen.getByLabel("Name", { exact: true }).fill("Updated preview");
  await expect(save).toBeVisible();
  await specimen.getByLabel("Simulate a save error").check();
  await save.click();
  await expect(specimen.getByRole("alert")).toContainText("Your changes are still here");
  await expect(specimen.getByLabel("Name", { exact: true })).toHaveValue("Updated preview");
  await specimen.getByLabel("Simulate a save error").uncheck();
  await save.click();
  await expect(save).toHaveCount(0);
  await page.screenshot({
    path: `artifacts/surfaces/settings-${test.info().project.name}.png`,
    style: "nextjs-portal { visibility: hidden }",
  });
});

test("side editor keeps actions visible while its body scrolls and protects dirty input", async ({
  page,
}) => {
  await page.goto("/design-system?view=side-panel-editor");
  const trigger = page.getByRole("button", { name: "Open record editor", exact: true }).first();
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Project name", { exact: true }).fill("Unsaved panel");
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Keep editing" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(dialog).toBeVisible();
  const viewport = page.viewportSize()!;
  await page.setViewportSize({ width: viewport.width, height: 550 });
  await page.evaluate(() => document.fonts.ready);
  const geometry = await dialog.evaluate((element) => {
    const footer = element.querySelector('[data-slot="sheet-footer"]')!;
    const body = footer.previousElementSibling!;
    body.scrollTop = body.scrollHeight;
    return {
      width: element.getBoundingClientRect().width,
      viewport: innerWidth,
      footerBottom: footer.getBoundingClientRect().bottom,
      height: innerHeight,
      scroll: body.scrollTop,
    };
  });
  expect(geometry.scroll).toBeGreaterThan(0);
  expect(geometry.footerBottom).toBeLessThanOrEqual(geometry.height);
  if (geometry.viewport < 640) expect(geometry.width).toBeCloseTo(geometry.viewport, 1);
  await dialog.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(dialog.getByRole("status")).toContainText("Saved");
  await page.screenshot({
    path: `artifacts/surfaces/editor-${test.info().project.name}.png`,
    style: "nextjs-portal { visibility: hidden }",
  });
  if (geometry.viewport < 640) await page.keyboard.press("Escape");
  else await page.locator('[data-slot="sheet-overlay"]').click({ position: { x: 1, y: 1 } });
  await expect(dialog).toBeHidden();
});

test("short decisions fit and actionable feedback is available without hover", async ({ page }) => {
  await page.goto("/design-system?view=modal");
  await page.getByRole("button", { name: "Open short decision" }).click();
  const dialog = page.getByRole("dialog");
  const width = await dialog.evaluate((element) => element.getBoundingClientRect().width);
  expect(width).toBeLessThanOrEqual(384);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.goto("/design-system?view=toast");
  await page.getByRole("button", { name: "Show feedback with an action" }).click();
  await expect(page.locator("[data-preview-notice]")).toHaveCount(0);
  const undo = page
    .locator("[data-sileo-toast]")
    .getByRole("button", { name: "Undo", exact: true });
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(page.locator("[data-preview-notice]")).toBeVisible();
});

test("outside dismisses both a regular decision and an alert without confirming", async ({
  page,
}) => {
  await page.goto("/design-system?view=modal");
  await page.getByRole("button", { name: "Open short decision", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.locator('[data-slot="dialog-overlay"]').click({ position: { x: 2, y: 2 } });
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.goto("/design-system?view=alert-modal");
  const trigger = page.getByRole("button", { name: "Open confirmation", exact: true });
  await trigger.click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.mouse.click(2, 2);
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("alertdialog")).toBeHidden();
  await expect(trigger).toBeFocused();
});
