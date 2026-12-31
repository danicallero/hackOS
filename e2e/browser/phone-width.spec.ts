import type { Page } from "@playwright/test";
import { auditFixture } from "./audit-fixture";
import { expect, test } from "./fixtures";

// #2083 (H55), docs/design/ui-standard.md §2: a page is as wide as the phone, whatever is focused in it.
test.skip(({ browserName }) => browserName === "firefox", "Firefox does not emulate a phone");
test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 760 } });

const WIDTHS = [320, 390, 430];
const PUBLIC = [
  "/",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password?token=x",
  "/verify",
  "/terms",
];
const STAFF = [
  "/inbox",
  "/timetable",
  "/announcements",
  "/applications",
  "/applications/new",
  "/challenges",
  "/enterprises",
  "/gallery",
  "/help-desk",
  "/logistics",
  "/my-applications",
  "/people",
  "/permissions",
  "/projects",
  "/queue",
  "/reports",
  "/schedule",
  "/settings/event",
  "/settings/libraries",
  "/settings/profile",
  "/translations",
  "/users",
];

/**
 * WebKit with a window, as the nightly runs it, lays an emulated phone out at the size before the last
 * one, so the size is set until the page has that width.
 */
async function resizePhone(page: Page, width: number) {
  let height = 760;
  await expect(async () => {
    await page.setViewportSize({ width, height });
    height = height === 760 ? 761 : 760;
    await expect
      .poll(() => page.evaluate(() => document.documentElement.clientWidth), { timeout: 500 })
      .toBe(width);
  }).toPass({ timeout: 10_000 });
}

for (const [group, paths, signedIn] of [
  ["public", PUBLIC, false],
  ["staff", STAFF, true],
] as const) {
  for (const path of paths) {
    test(`${group} ${path} fits a phone and its fields do not zoom`, async ({ page }) => {
      await auditFixture(page, signedIn, "light");
      await page.goto(path);
      await expect(page.locator("html")).toHaveAttribute("data-locale-ready", "true");
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      for (const width of WIDTHS) {
        await resizePhone(page, width);
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), {
            message: `sideways scroll at ${width} px`,
          })
          .toBeLessThanOrEqual(0);
      }
      const small = await page
        .locator('input, textarea, select, [contenteditable="true"]')
        .evaluateAll((fields) =>
          fields
            .filter((field) => Number.parseFloat(getComputedStyle(field).fontSize) < 16)
            .map((field) => field.outerHTML.slice(0, 160)),
        );
      expect(small).toEqual([]);
    });
  }
}

test("a search inside a menu does not zoom either", async ({ page }) => {
  await auditFixture(page, true, "light");
  await page.goto("/design-system?view=command");
  const search = page.locator('[data-slot="command-input"]').first();
  await expect(search).toBeVisible();
  await expect(search).toHaveCSS("font-size", "16px");
  // Safari's page zoom at 75 % (lib/page-zoom.ts).
  await page.evaluate(() =>
    document.documentElement.style.setProperty("--page-zoom-inverse", "1.34"),
  );
  const size = () => search.evaluate((node) => Number.parseFloat(getComputedStyle(node).fontSize));
  await expect.poll(size).toBeCloseTo(21.44, 2);
});

test("a button that keeps only its icon is a circle with the icon in the centre", async ({
  page,
}) => {
  await auditFixture(page, false, "light");
  await page.goto("/terms");
  const buttons = page.locator("[data-public-top-bar] .button");
  await expect(buttons).toHaveCount(3);
  for (const button of await buttons.all()) {
    const { width, height, off } = await button.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const icon = [...node.querySelectorAll("svg")]
        .map((svg) => svg.getBoundingClientRect())
        .find((rect) => rect.width > 0)!;
      return {
        width: box.width,
        height: box.height,
        off: (icon.left + icon.right - box.left - box.right) / 2,
      };
    });
    expect(width).toBe(height);
    expect(Math.abs(off)).toBeLessThanOrEqual(0.5);
  }
});

test("a button flush with the edge of the page does not make it scroll sideways", async ({
  page,
}) => {
  await auditFixture(page, true, "light");
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto("/challenges/1");
  const language = page.getByRole("button", { name: /Writing language/ }).first();
  await expect(language).toBeVisible();
  const { right, scroll } = await language.evaluate((node) => ({
    right: node.getBoundingClientRect().right,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(right).toBeLessThanOrEqual(320);
  expect(scroll).toBe(320);
});
