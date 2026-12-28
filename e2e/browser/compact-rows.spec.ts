import type { Locator, Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

// docs/design/ui-standard.md §2: on a phone the content starts as high as it can (H55).

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const enterprise = (id: number) => ({
  id,
  name: `Company ${String(id).padStart(2, "0")}`,
  description: null,
  website: null,
  logo_url: null,
  visibility: "hidden",
  is_sponsor: true,
  priority: id,
  created_at: "2026-10-01T00:00:00.000Z",
});

async function open(page: Page, path: string) {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "es");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const api = new URL(route.request().url()).pathname;
    if (api === "/api/me/public-profile") return route.fallback();
    if (api === "/api/me")
      return route.fulfill({
        json: { ...shellUser, language: "es", capabilities: [CAPABILITIES.ADMIN_ALL] },
      });
    if (api === "/api/enterprises")
      return route.fulfill({
        json: { enterprises: Array.from({ length: 60 }, (_, index) => enterprise(index + 1)) },
      });
    if (api === "/api/users")
      return route.fulfill({
        json: {
          users: Array.from({ length: 60 }, (_, index) => ({
            ...shellUser,
            id: index + 100,
            name: `Person ${index + 1}`,
            surname: "Example",
          })),
        },
      });
    if (api === "/api/roles") return route.fulfill({ json: [] });
    return route.fulfill({ json: { items: [], announcements: [], total: 0 } });
  });
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
}

const middle = async (locator: Locator) => {
  const box = (await locator.boundingBox())!;
  return box.y + box.height / 2;
};

test("an action left without its label always shows its icon", async ({ page }) => {
  await open(page, "/users");
  const action = page.locator("main [data-icon-only]").first();
  const shown = await action.evaluate((button) => {
    const icon = button.querySelector("svg")!;
    icon.classList.add("hidden");
    return getComputedStyle(icon).display;
  });
  expect(shown).not.toBe("none");
});

test("header actions stay on the title's row and keep their names", async ({ page }) => {
  await open(page, "/enterprises");
  const title = await middle(page.getByRole("heading", { level: 1 }));
  const header = page.locator("[data-slot=page-header]");
  const create = header.getByRole("button", { name: "Crear empresa", exact: true });
  expect(Math.abs((await middle(create)) - title)).toBeLessThan(8);
  expect(Math.abs((await middle(header.locator('a[href="/sponsor-faq"]'))) - title)).toBeLessThan(
    8,
  );
  expect((await create.boundingBox())!.width).toBeLessThan(50);
  await page.setViewportSize({ width: 1280, height: 800 });
  expect((await create.boundingBox())!.width).toBeGreaterThan(100);
});

test("the order of a list shares the search's row and still sorts", async ({ page }) => {
  await open(page, "/enterprises");
  const toolbar = page.locator("[data-slot=list-toolbar]");
  const order = toolbar.getByRole("button", { name: "Ordenar", exact: true });
  await expect(order).toBeVisible();
  expect(
    Math.abs((await middle(order)) - (await middle(toolbar.getByRole("searchbox")))),
  ).toBeLessThan(4);
  await order.click();
  await page.getByRole("menuitemradio", { name: "Prioridad" }).click();
  await toolbar.getByRole("button", { name: /ascendente/i }).click();
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: /^.*Company/ })
      .first(),
  ).toContainText("Company 60");
});

test("the pages of a list are one row", async ({ page }) => {
  await open(page, "/users");
  const footer = page.getByRole("navigation", { name: "Paginación" });
  await expect(footer.getByRole("button", { name: "Siguiente" })).toBeVisible();
  expect((await footer.boundingBox())!.height).toBeLessThan(76);
});

// A desktop scrollbar takes 10 px of these: 385 leaves the 375 px of a small phone.
for (const width of [390, 385]) {
  test(`a title of two lines keeps its first line level with the controls at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await open(page, "/certificates");
    const line = await page.getByRole("heading", { level: 1 }).evaluate((title) => {
      const range = document.createRange();
      range.selectNodeContents(title);
      const [first, second] = range.getClientRects();
      return { middle: first.top + first.height / 2, right: first.right, wraps: Boolean(second) };
    });
    expect(line.wraps).toBe(true);
    const header = page.locator("[data-slot=page-header]");
    const back = header.getByRole("link", { name: /Volver/ });
    const settings = header.getByRole("link", { name: "Configuración de certificados" });
    for (const control of [back, settings])
      expect(Math.abs((await middle(control)) - line.middle)).toBeLessThan(2);
    expect((await settings.boundingBox())!.x).toBeGreaterThanOrEqual(line.right);
  });
}

test.describe("with a mouse", () => {
  test.use({ hasTouch: false });

  test("rows are 40 px, and their menu waits for the pointer where there is one", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, "/users");
    const person = page.locator("main tbody tr").nth(1);
    await expect(person).toBeVisible();
    // With or without its hairline.
    expect([40, 41]).toContain(Math.round((await person.boundingBox())!.height));

    await page.goto("/design-system?view=data-table");
    const row = page.locator("tbody tr:has(button[aria-haspopup=menu])").first();
    const menu = row.locator("button[aria-haspopup=menu]");
    await expect(row).toBeVisible();
    await page.mouse.move(0, 0);
    // The phone profile has no mouse even so.
    const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
    await expect(menu).toHaveCSS("opacity", touch ? "1" : "0");
    await row.hover();
    await expect(menu).toHaveCSS("opacity", "1");
  });
});

test("the search keeps a usable width on a phone and never fills a wide list", async ({ page }) => {
  await open(page, "/users");
  const search = page.locator("[data-slot=list-toolbar]").getByRole("searchbox");
  expect((await search.boundingBox())!.width).toBeGreaterThanOrEqual(144);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(async () => (await search.boundingBox())!.width).toBeLessThanOrEqual(400);
  expect((await search.boundingBox())!.width).toBeGreaterThan(240);
});

test("the first change of a form does not move what is around its save state", async ({ page }) => {
  await open(page, "/design-system?view=form-actions");
  const form = page.locator("form:has(input):has([role=status])").first();
  const state = form.getByRole("status");
  await expect(state).toBeEmpty();
  const before = (await form.boundingBox())!.height;
  expect((await state.boundingBox())!.height).toBeGreaterThan(0);
  await form.getByRole("textbox").fill("Sample");
  await expect(state).not.toBeEmpty();
  expect((await form.boundingBox())!.height).toBe(before);
});
