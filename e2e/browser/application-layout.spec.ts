import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";
import { responsesApiJson } from "./responses-stub";

// H12/H36
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/**", async (route) => {
    if (new URL(route.request().url()).pathname === "/api/me/public-profile") {
      return route.fallback();
    }
    const path = new URL(route.request().url()).pathname;
    const data =
      path === "/api/me"
        ? {
            ...shellUser,
            capabilities: [
              CAPABILITIES.APPLICATIONS_MANAGE,
              CAPABILITIES.APPLICATIONS_REVIEW,
              CAPABILITIES.APPLICATIONS_DECIDE,
              CAPABILITIES.EXPORTS_RUN,
            ],
          }
        : path === "/api/applications/1"
          ? {
              id: 1,
              name: "Participant form",
              template: [
                {
                  key: "cv",
                  kind: "file",
                  label: { en: "CV", es: "CV", gl: "CV" },
                  shareable_with_sponsors: true,
                },
                { key: "field_3", kind: "file", label: { en: "", es: "", gl: "" } },
              ],
              sections: [],
              grants_role_ids: [],
              description: null,
              open_at: null,
              close_at: null,
              capacity: 100,
              confirmation_window_hours: 48,
              ask_shirt_size: false,
              ask_food_intolerances: false,
              current_form_version: 1,
              has_confirmed_responses: false,
            }
          : path.startsWith("/api/applications/1/responses")
            ? responsesApiJson(new URL(route.request().url()), [
                {
                  id: 10,
                  user_id: 22,
                  name: "Sofía Martínez",
                  email: "sofia@example.test",
                  status: "confirmed",
                  responses: {},
                  staff_notes: null,
                  submitted_at: "2026-09-18T15:48:00Z",
                  decision_sent_at: "2026-09-19T15:48:00Z",
                  confirmation_expires_at: null,
                  confirmed_at: "2026-09-19T16:00:00Z",
                  declined_at: null,
                  avg_score: null,
                  review_count: 0,
                  reviews: [],
                },
              ])
            : path === "/api/exports/applications/catalog"
              ? { profile: [], metadata: [], applications: [] }
              : {};
    await route.fulfill({ json: data });
  });
});

test("sent decisions expose every column and use the shared list controls", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "chromium", "Desktop geometry regression");
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/applications/1?tab=sent");
    const table = page.getByRole("table");
    await expect(table).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const geometry = await table.evaluate((element) => ({
      width: element.getBoundingClientRect().width,
      scrollWidth: element.parentElement!.scrollWidth,
      available: element.parentElement!.clientWidth,
      lastColumnRight: element.querySelector("th:last-child")!.getBoundingClientRect().right,
      viewport: innerWidth,
      searchWidth: document.getElementById("response-search")!.getBoundingClientRect().width,
      searchTrackWidth: document
        .getElementById("response-search")!
        .parentElement!.getBoundingClientRect().width,
    }));
    expect(geometry.scrollWidth).toBe(geometry.available);
    expect(geometry.lastColumnRight).toBeLessThan(geometry.viewport);
    expect(geometry.width).toBeLessThanOrEqual(geometry.viewport);
    // docs/design/ui-standard.md §2: a toolbar search is 320-400 px wide from 768 px up.
    expect(geometry.searchWidth).toBeGreaterThanOrEqual(320);
    expect(geometry.searchWidth).toBeLessThanOrEqual(400);
    expect(Math.abs(geometry.searchWidth - geometry.searchTrackWidth)).toBeLessThan(1);
    await page.getByRole("searchbox").fill("Nobody");
    await expect(table.getByText("Sofía Martínez")).toHaveCount(0);
  }
});

test("mobile responses use readable rows and one export menu opens a persistent editor", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "mobile-chromium", "Mobile composition regression");
  await page.goto("/applications/1?tab=sent");
  const cookies = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  if (await cookies.isVisible()) await cookies.locator("button").first().click();
  const sidebar = page.getByRole("button", { name: "Toggle sidebar", exact: true });
  const title = page.getByRole("heading", { name: "Participant form", exact: true });
  const back = page.getByRole("link", { name: "Back to Applications", exact: true });
  const sidebarBounds = await sidebar.boundingBox();
  const titleBounds = await title.boundingBox();
  const arrowBounds = await back.locator("svg").boundingBox();
  expect(sidebarBounds).not.toBeNull();
  expect(titleBounds).not.toBeNull();
  expect(arrowBounds).not.toBeNull();
  expect(
    Math.abs(
      titleBounds!.y + titleBounds!.height / 2 - sidebarBounds!.y - sidebarBounds!.height / 2,
    ),
  ).toBeLessThan(3);
  // docs/design/ui-standard.md §1: the way back starts the title row, after the sidebar control.
  expect(arrowBounds!.x - (sidebarBounds!.x + sidebarBounds!.width)).toBeGreaterThanOrEqual(8);
  expect(
    Math.abs(
      arrowBounds!.y + arrowBounds!.height / 2 - sidebarBounds!.y - sidebarBounds!.height / 2,
    ),
  ).toBeLessThan(3);

  const row = page.getByRole("button", { name: "Sofía Martínez sofia@example.test", exact: true });
  await expect(row).toBeVisible();
  await expect(page.getByRole("table")).toBeHidden();
  const record = row.locator("..");
  await expect(record).toContainText("Confirmed");
  await expect(record.locator("dl")).toContainText("Communication");
  await expect(record.locator("dl")).not.toContainText("Score");
  await expect(record.locator("dl")).not.toContainText("Confirmation deadline");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const search = await page.getByRole("searchbox").boundingBox();
  const filter = await page.getByRole("button", { name: "Filters", exact: true }).boundingBox();
  const sort = await page.getByRole("button", { name: "Sort", exact: true }).boundingBox();
  const exportControl = await page
    .getByRole("button", { name: "Export", exact: true })
    .boundingBox();
  expect(search).not.toBeNull();
  expect(filter).not.toBeNull();
  expect(sort).not.toBeNull();
  expect(exportControl).not.toBeNull();
  // H14
  expect(exportControl!.width).toBeGreaterThanOrEqual(44);
  expect(Math.abs(exportControl!.width - exportControl!.height)).toBeLessThan(1);
  const exportIcon = await page
    .getByRole("button", { name: "Export", exact: true })
    .locator("svg")
    .boundingBox();
  expect(exportIcon).not.toBeNull();
  expect(
    Math.abs(exportIcon!.x + exportIcon!.width / 2 - exportControl!.x - exportControl!.width / 2),
  ).toBeLessThan(1);
  // docs/design/ui-standard.md §2: Sort follows Filter, and what would leave the search too narrow
  // ends the next line.
  expect(Math.abs(filter!.y - sort!.y)).toBeLessThan(2);
  expect(sort!.x - filter!.x - filter!.width).toBeLessThan(12);
  const moreExports = await page
    .locator("[data-slot=list-toolbar] [data-slot=split-button]")
    .boundingBox();
  expect(moreExports!.x + moreExports!.width).toBeCloseTo(sort!.x + sort!.width, 0);
  expect(moreExports!.y - sort!.y - sort!.height).toBeCloseTo(8, 0);
  expect(filter!.x - search!.x - search!.width).toBeLessThan(12);
  await page.screenshot({
    path: `artifacts/surfaces/application-mobile-${info.project.name}.png`,
    style: "nextjs-portal { visibility: hidden }",
  });
  const exportButton = page.getByRole("button", { name: "Export", exact: true });
  await expect(exportButton).toHaveCount(1);
  await page.getByRole("button", { name: "Attachments (ZIP)", exact: true }).click();
  await expect(
    page.getByRole("menuitem", { name: "Download CV (ZIP)", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("menuitem", { name: "Download Attachment 2 (ZIP)", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("menu")).not.toContainText("field_3");
  await expect(
    page.getByRole("menuitem", { name: "Download CV shared with sponsors (ZIP)", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    path: `artifacts/surfaces/application-export-menu-${info.project.name}.png`,
    style: "nextjs-portal { visibility: hidden }",
  });
  await page.keyboard.press("Escape");
  await exportButton.click();
  await expect(page.getByRole("dialog", { name: "Export application data" })).toBeVisible();
  await page.screenshot({
    animations: "disabled",
    path: `artifacts/surfaces/application-export-${info.project.name}.png`,
    style: "nextjs-portal { visibility: hidden }",
  });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Export application data" })).toBeHidden();
  await expect(exportButton).toBeFocused();
});

test("applied filters stay in one scrollable row below mobile search", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-chromium", "Mobile filter layout");
  await page.goto("/applications/1?tab=sent");
  const cookies = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  if (await cookies.isVisible()) await cookies.locator("button").first().click();

  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByRole("menuitem", { name: "Status", exact: true }).click();
  const statuses = page.getByRole("menuitemcheckbox");
  await expect(statuses).toHaveCount(5);
  for (const status of await statuses.all()) await status.click();
  await page.getByRole("menuitem", { name: "Back", exact: true }).click();
  await page.getByRole("menuitem", { name: "Your review", exact: true }).click();
  await page.getByRole("menuitemcheckbox", { name: "Reviewed by you", exact: true }).click();
  await page.keyboard.press("Escape");

  // One pill for each filter, however many values it has.
  const pills = page.getByRole("button", { name: /^Remove / });
  await expect(pills).toHaveCount(2);
  const pillRow = page.locator(".edge-fade").filter({ has: pills });
  const search = await page.getByRole("searchbox").boundingBox();
  const row = await pillRow.boundingBox();
  expect(row!.y).toBeGreaterThan(search!.y + search!.height);
  expect(await pillRow.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: "artifacts/surfaces/application-mobile-filters.png",
    style: "nextjs-portal { visibility: hidden }",
  });
  await pills.last().scrollIntoViewIfNeeded();
  expect(await pillRow.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await pills.last().click();
  await expect(pills).toHaveCount(1);
});

test("mobile form directory keeps long names readable as links (H11)", async ({ page }, info) => {
  test.skip(info.project.name !== "mobile-chromium", "Mobile composition regression");
  await page.setViewportSize({ width: 320, height: 800 });
  await page.route("**/api/applications", (route) =>
    route.fulfill({
      json: {
        applications: [
          {
            id: 1,
            name: "Participant registration and project application",
            template: [],
            granted_role_name: "Participant",
            capacity: 100,
          },
        ],
      },
    }),
  );
  await page.goto("/applications");
  const cookie = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  if (await cookie.isVisible()) await cookie.locator("button").first().click();
  const row = page.getByRole("link", {
    name: /Participant registration and project application/,
  });
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("href", "/applications/1");
  await expect(page.getByRole("table")).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: "artifacts/surfaces/application-directory-mobile.png",
    animations: "disabled",
    style: "nextjs-portal { visibility: hidden }",
  });
});
