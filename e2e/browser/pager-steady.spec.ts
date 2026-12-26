import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const roster = (total: number) =>
  Array.from({ length: total }, (_, index) => ({
    id: index + 1,
    name: `Person ${index + 1}`,
    surname: "Roster",
    email: `person${index + 1}@example.com`,
    emailVerified: true,
    visibleRoleName: "Organizer",
    applicationStatus: null,
    badgeId: null,
    language: "en",
    shirtSize: "M",
    foodIntolerances: [],
    foodIntoleranceNotes: null,
    confirmedSpot: false,
    isTestAccount: false,
    image: null,
    createdAt: new Date(Date.UTC(2026, 9, 1, 12, 0, total - index)).toISOString(),
  }));

const log = (total: number) =>
  Array.from({ length: total }, (_, index) => ({
    id: index + 1,
    actor_id: 1,
    actor_name: "Ada",
    actor_surname: "Lovelace",
    actor_email: "ada@example.com",
    action: "user.updated",
    entity_type: "user",
    entity_id: String(index + 1),
    entity_label: index % 7 === 0 ? "A much longer name that takes a second line" : "Grace",
    source: null,
    reason: null,
    ip: null,
    user_agent: null,
    before: null,
    after: null,
    created_at: new Date(Date.UTC(2026, 9, 1, 12, 0, index)).toISOString(),
  }));

async function open(page: Page, path: string, totals = { people: 205, log: 120 }) {
  const people = roster(totals.people);
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const offset = Number(url.searchParams.get("offset"));
    const limit = Number(url.searchParams.get("limit"));
    if (url.pathname === "/api/me/public-profile") return route.fallback();
    let body: unknown = { items: [], total: 0 };
    if (url.pathname === "/api/me") body = { ...shellUser, capabilities: [CAPABILITIES.ADMIN_ALL] };
    if (url.pathname === "/api/users")
      body = { users: people.slice(offset, offset + limit), total: people.length };
    if (url.pathname === "/api/audit") {
      await new Promise((resolve) => setTimeout(resolve, 150));
      body = { items: log(totals.log).slice(offset, offset + limit), total: totals.log };
    }
    await route.fulfill({ json: body });
  });
  await page.goto(path);
  await page.locator('aside[aria-labelledby="cookie-notice-title"] button').first().click();
  await expect(page.getByRole("navigation", { name: "Pagination" })).toContainText(
    new RegExp(`of (${totals.people}|${totals.log})`),
  );
}

/** The strip under the page field, where only its focus ring paints. */
async function ringShowsBelow(page: Page) {
  const field = page.getByRole("navigation", { name: "Pagination" }).getByRole("textbox");
  const strip = async () => {
    const box = (await field.boundingBox())!;
    const clip = { x: box.x + box.width / 2 - 5, y: box.y + box.height + 1, width: 10, height: 2 };
    return (await page.screenshot({ clip })).toString("base64");
  };
  await field.blur();
  await page.waitForTimeout(300);
  const rest = await strip();
  await field.focus();
  await expect.poll(strip).not.toBe(rest);
}

for (const [name, path] of [
  ["a list paged on screen", "/users"],
  ["a list paged by the server", "/audit"],
] as const) {
  for (const from of ["top", "bottom"] as const) {
    test(`${name}: Next stays under the pointer from the ${from} of the page`, async ({ page }) => {
      await open(page, path);
      const pager = page.getByRole("navigation", { name: "Pagination" });
      const next = pager.getByRole("button", { name: "Next", exact: true });
      if (from === "bottom")
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(next).toBeInViewport({ ratio: 1 });
      const place = (await next.boundingBox())!;
      const x = place.x + place.width / 2;
      const y = place.y + place.height / 2;
      for (let press = 0; press < 8; press++) {
        await page.mouse.click(x, y);
        const now = (await next.boundingBox())!;
        expect(Math.abs(now.x - place.x)).toBeLessThan(1);
        expect(Math.abs(now.y - place.y)).toBeLessThan(1);
      }
      await expect(next).toHaveAttribute("aria-disabled", "true");
      await expect(pager).toContainText(/(201–205|101–120) of/);
      await page.waitForTimeout(300);
      expect(Math.abs((await next.boundingBox())!.y - place.y)).toBeLessThan(1);
    });
  }
}

test("a new page opens at its first row and the keyboard keeps its place", async ({ page }) => {
  await open(page, "/users");
  const pager = page.getByRole("navigation", { name: "Pagination" });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const next = pager.getByRole("button", { name: "Next", exact: true });
  await next.focus();
  for (let press = 0; press < 6; press++) await page.keyboard.press("Enter");
  await expect(next).toBeFocused();
  await expect(page.getByRole("link", { name: /^Person 201 Roster/ })).toBeInViewport();
});

test("typing a page goes to it, and a number past the end opens the last one", async ({ page }) => {
  await open(page, "/audit");
  const pager = page.getByRole("navigation", { name: "Pagination" });
  const next = pager.getByRole("button", { name: "Next", exact: true });
  const place = (await next.boundingBox())!;
  await pager.getByRole("textbox", { name: "Page 1 of 3" }).fill("2");
  await page.keyboard.press("Enter");
  await expect(pager).toContainText("51–100 of 120");
  await page.keyboard.type("99");
  await page.keyboard.press("Enter");
  const field = pager.getByRole("textbox", { name: "Page 3 of 3" });
  await expect(field).toHaveValue("3");
  await expect(field).toBeFocused();
  await ringShowsBelow(page);
  await field.fill("1");
  await page.keyboard.press("Escape");
  await expect(field).toHaveValue("3");
  expect(Math.abs((await next.boundingBox())!.x - place.x)).toBeLessThan(1);
});

test("Next keeps no colour once the pointer leaves it", async ({ page, isMobile }) => {
  test.skip(isMobile, "A touch screen has no pointer to leave it");
  await open(page, "/audit");
  const next = page.getByRole("button", { name: "Next", exact: true });
  const colour = () => next.evaluate((node) => getComputedStyle(node).backgroundColor);
  const rest = await colour();
  await next.click();
  await expect.poll(colour).not.toBe(rest);
  await page.mouse.move(5, 5);
  await expect.poll(colour).toBe(rest);
});

test.describe("on a touch phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });
  for (const path of ["/audit", "/users"])
    test(`the pager of ${path} fits one row`, async ({ page }) => {
      await open(page, path, { people: 2339, log: 2339 });
      const pager = page.getByRole("navigation", { name: "Pagination" });
      await pager.getByRole("textbox").fill("16");
      await page.keyboard.press("Enter");
      await expect(pager).toContainText("751–800 of 2339");
      const row = await pager.evaluate((nav) => ({
        overflow: nav.scrollWidth - nav.clientWidth,
        lines: Math.max(
          ...[...nav.querySelectorAll("span:not(.sr-only)")].map((node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
          }),
        ),
      }));
      expect(row).toEqual({ overflow: 0, lines: 1 });
      await ringShowsBelow(page);
    });
});
