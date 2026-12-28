import type { Locator, Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";
import { expectColumnsLevel } from "./record-alignment";

const LONG_NOTE = "No shellfish, and the kitchen must keep a separate board. ".repeat(4).trim();

async function openPerson(page: Page, tab?: string) {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile" || path === "/api/realtime/stream")
      return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, capabilities: [CAPABILITIES.USERS_READ, CAPABILITIES.USERS_WRITE] },
      });
    if (path === "/api/users/20")
      return route.fulfill({
        json: {
          ...shellUser,
          id: 20,
          email: "ada@example.com",
          name: "Ada",
          surname: "Applicant",
          foodIntolerances: [],
          foodIntoleranceNotes: null,
          shirtSize: "M",
          dni: null,
          badgeId: null,
          notes: null,
          image: null,
          createdAt: "2026-11-01T12:00:00Z",
        },
      });
    if (path === "/api/public/food-intolerances")
      return route.fulfill({
        json: {
          intolerances: [
            { id: 1, label: { es: "Gluten", gl: "Glute", en: "Gluten" } },
            { id: 2, label: { es: "Lactosa", gl: "Lactosa", en: "Lactose" } },
          ],
        },
      });
    if (path === "/api/users/20/activity") return route.fulfill({ json: { passes: [] } });
    if (path === "/api/users/20/ticket")
      return route.fulfill({ json: { ticketToken: null, badgeId: null } });
    return route.fulfill({ json: {} });
  });
  await page.goto(tab ? `/users/20?tab=${tab}` : "/users/20");
  const details = page.getByRole("region", { name: "Profile details", exact: true });
  await expect(details).toBeVisible();
  return details;
}

async function box(locator: Locator) {
  const bounds = await locator.boundingBox();
  if (!bounds) throw new Error("not rendered");
  return bounds;
}

for (const tab of ["attendance", "access"])
  test(`a person's properties are level with ${tab}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPerson(page, tab);
    await expectColumnsLevel(page, tab);
  });

/** H55 */
test("a property edits in its own box, grows, and keeps its actions beside the panel", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1800, height: 1000 });
  const details = await openPerson(page);
  const trigger = details.getByRole("button", { name: /^Dietary notes/ });
  const staffNotes = details.getByRole("button", { name: /^Staff notes/ });
  const closed = await box(trigger);
  const left = (await box(details.getByRole("button", { name: /^First name/ }))).x;
  for (const name of [/^Shirt size/, /^Intolerances/])
    expect((await box(details.getByRole("combobox", { name }))).x).toBeCloseTo(left, 0);
  if (!info.project.use.hasTouch)
    for (const row of await details.locator("dd").all())
      expect((await box(row)).height).toBeCloseTo(32, 0);

  await trigger.click();
  const field = details.getByRole("textbox", { name: "Dietary notes" });
  const opened = await box(field);
  for (const side of ["x", "y", "width", "height"] as const)
    expect(opened[side]).toBeCloseTo(closed[side], 0);
  const panel = await box(details);
  const cancel = await box(details.getByRole("button", { name: "Cancel editing", exact: true }));
  const save = await box(details.getByRole("button", { name: "Save changes", exact: true }));
  expect(save.x).toBeGreaterThanOrEqual(panel.x + panel.width);
  expect(cancel.x + cancel.width).toBeLessThanOrEqual(1800);
  await page.screenshot({ path: info.outputPath("property-open.png") });

  const below = (await box(staffNotes)).y;
  await field.fill(LONG_NOTE);
  expect((await box(field)).height).toBeGreaterThan(opened.height + 40);
  expect((await box(staffNotes)).y).toBeGreaterThan(below + 40);
  expect(await field.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThan(2);
  await page.screenshot({ path: info.outputPath("property-grown.png") });

  await field.press("Escape");
  await expect(trigger).toBeFocused();

  await details.getByRole("combobox", { name: /^Intolerances/ }).click();
  await page.getByRole("option", { name: "Gluten" }).click();
  await page.getByRole("option", { name: "Lactose" }).click();
  await page.screenshot({ path: info.outputPath("property-multi.png") });
});

/** H55 */
for (const height of [1000, 330]) {
  test(`a property list joins its value as one box at height ${height}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height });
    await openPerson(page);
    for (const [name, slot] of [
      ["Language", "listbox"],
      ["Intolerances", "dialog"],
    ] as const) {
      // By attribute: an open Select hides the rest of the page from the accessibility tree.
      const trigger = page.locator(`[role="combobox"][aria-label^="${name}"]`);
      await trigger.evaluate((node, block) => node.scrollIntoView({ block }), "end" as const);
      await trigger.click();
      const list = page.getByRole(slot);
      await expect(list).toBeVisible();
      const [head, body] = [await box(trigger), await box(list)];
      expect(body.x).toBeCloseTo(head.x, 0);
      expect(body.width).toBeCloseTo(head.width, 0);
      const above = body.y < head.y;
      expect(above ? body.y + body.height : body.y).toBeCloseTo(
        above ? head.y : head.y + head.height,
        0,
      );
      const surface = (node: Element) => getComputedStyle(node).backgroundColor;
      expect(await trigger.evaluate(surface)).toBe(await list.evaluate(surface));
      expect(await list.evaluate(surface)).toBe(await page.locator("body").evaluate(surface));
      const frame = await list.evaluate((node) => getComputedStyle(node, "::before").width);
      expect(Number.parseFloat(frame)).toBeCloseTo(body.width, 0);
      const option = await box(page.getByRole("option").first());
      expect(option.x + option.width).toBeLessThanOrEqual(body.x + body.width);
      await expect(page.getByRole("option").first()).toBeInViewport({ ratio: 0.99 });
      await expect(page.getByRole("option").nth(1)).toBeInViewport({ ratio: 0.99 });
      await page.screenshot({ path: info.outputPath(`attached-${slot}-${height}.png`) });
      await page.keyboard.press("Escape");
      await expect(list).toBeHidden();
    }
  });
}

/** H55 */
test("a list opened while the previous property saves stays open", async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 1000 });
  const details = await openPerson(page);
  let finishSave = () => {};
  const held = new Promise<void>((resolve) => {
    finishSave = resolve;
  });
  await page.route("**/api/users/20", async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    await held;
    return route.fulfill({ json: {} });
  });
  await details.getByRole("button", { name: /^Dietary notes/ }).click();
  await details.getByRole("textbox", { name: "Dietary notes" }).fill("No shellfish");
  await details.getByRole("button", { name: "Save changes", exact: true }).click();
  await details.getByRole("combobox", { name: /^Intolerances/ }).click();
  await expect(page.getByRole("option", { name: "Gluten" })).toBeVisible();
  finishSave();
  await expect(page.getByText(/dietary notes.*(saved|updated)/i).first()).toBeAttached();
  await expect(page.getByRole("option", { name: "Gluten" })).toBeVisible();
});

/** H55 */
for (const width of [390, 1280]) {
  test(`property actions stay in the row without room beside the panel at ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const details = await openPerson(page);
    if (width < 768) await details.getByRole("button", { name: /show all/i }).click();
    await details.getByRole("button", { name: /^Dietary notes/ }).click();
    const cancel = await box(details.getByRole("button", { name: "Cancel editing", exact: true }));
    expect(cancel.x + cancel.width).toBeLessThanOrEqual(width);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
    await page.screenshot({ path: info.outputPath(`property-inline-${width}.png`) });
  });
}

/** H55 */
test("a dialog field shows its whole focus ring", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openPerson(page);
  await page.getByRole("button", { name: /more actions/i }).click();
  await page.getByRole("menuitem", { name: /email/i }).click();
  const field = page.getByRole("dialog").getByRole("textbox");
  await field.focus();
  const room = await field.evaluate((node) => {
    let clip = node.parentElement;
    while (clip && getComputedStyle(clip).overflowY !== "auto") clip = clip.parentElement;
    if (!clip) throw new Error("no scroll body");
    const inner = node.getBoundingClientRect();
    const outer = clip.getBoundingClientRect();
    return {
      bottom: outer.bottom - inner.bottom,
      left: inner.left - outer.left,
      right: outer.right - inner.right,
      scrolls: clip.scrollHeight > clip.clientHeight,
    };
  });
  const ringWidth = 3;
  expect(room.bottom).toBeGreaterThanOrEqual(ringWidth);
  expect(room.left).toBeGreaterThanOrEqual(ringWidth);
  expect(room.right).toBeGreaterThanOrEqual(ringWidth);
  expect(room.scrolls).toBe(false);
  await page.screenshot({ path: info.outputPath("dialog-focus.png") });
});

test("the required mark appears without moving the value column", async ({ page, isMobile }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "es");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.goto("/design-system?view=record");
  const email = page.getByRole("button", { name: /^Correo electrónico: / });
  const team = page.getByRole("button", { name: /^Equipo: / });
  if (isMobile)
    await expect(async () => {
      await page.getByRole("button", { name: "Ver todo", exact: true }).click({ timeout: 1000 });
      await expect(team).toBeVisible({ timeout: 1000 });
    }).toPass();
  const before = await box(team);
  // The page is prerendered: a click before hydration opens nothing.
  await expect(async () => {
    await email.click({ timeout: 1000 });
    await expect(page.getByRole("textbox", { name: /^Correo electrónico/ })).toBeFocused({
      timeout: 1000,
    });
  }).toPass();
  expect(await box(team)).toEqual(before);
});

test("the keyboard focus is drawn on a view tab and on an editable value", async ({ page }) => {
  await page.goto("/design-system?view=record");
  const tabs = page.getByRole("tab");
  const value = page.getByRole("button", { name: /^Correo electrónico: / });
  for (const [control, from, key] of [
    [tabs.last(), tabs.first(), "End"],
    [value, page.getByRole("button", { name: /^Nombre: / }), "Tab"],
  ] as const) {
    // Before hydration the arrows and End do nothing.
    await expect(async () => {
      await from.focus();
      await page.keyboard.press(key);
      await expect(control).toBeFocused({ timeout: 1000 });
    }).toPass();
    const ring = await control.evaluate((element) => {
      const style = getComputedStyle(element);
      return { line: style.outlineStyle, width: style.outlineWidth, shadow: style.boxShadow };
    });
    expect(ring.line === "solid" || ring.shadow !== "none").toBe(true);
  }
});
