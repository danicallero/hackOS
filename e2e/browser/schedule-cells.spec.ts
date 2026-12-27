import type { Locator } from "@playwright/test";
import { expectErrorAt, expectLeavingAsks, openCells, undoButton } from "./editable-cells-stub";
import { expect, test } from "./fixtures";

const activity = (id: number, location: string | null) => ({
  id,
  title: `Workshop ${id}`,
  description: null,
  location,
  type: "workshop",
  startsAt: `2026-10-13T1${id}:00:00Z`,
  endsAt: `2026-10-13T1${id}:30:00Z`,
  visibility: "hidden",
  publishAt: null as string | null,
  audiences: [],
  notes: null,
  owners: [],
  primaryLanguage: "en",
  titleI18n: {},
  descriptionI18n: {},
});
const programme = {
  url: "/schedule",
  list: { path: "/api/schedule", body: (items: unknown[]) => ({ items }) },
  item: /^\/api\/schedule\/(\d+)$/,
  rows: [activity(1, "Main hall"), activity(2, null)],
};

/** Where the first glyph is painted, and in which face. */
const textAt = (locator: Locator) =>
  locator.evaluate((node) => {
    const style = getComputedStyle(node);
    const left =
      node.getBoundingClientRect().left +
      Number.parseFloat(style.borderLeftWidth) +
      Number.parseFloat(style.paddingLeft);
    return { left, font: style.fontFamily, size: style.fontSize };
  });

// H59
test("a time opens in place, explains an impossible value and undoes", async ({ page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "Keyboard scenario");
  await page.setViewportSize({ width: 1440, height: 900 });
  const server = await openCells(page, programme);
  const row = page.getByRole("row").filter({ hasText: "Workshop 1" });
  const starts = row.getByRole("button", { name: /^Edit Starts:/ });
  const field = row.getByRole("textbox", { name: "Starts", exact: true });
  const closed = await textAt(starts);
  const before = await starts.textContent();
  await starts.click();
  const opened = await textAt(field);
  expect(Math.abs(opened.left - closed.left)).toBeLessThanOrEqual(0.5);
  expect(opened).toMatchObject({ font: closed.font, size: closed.size });
  const uncovered = await row.locator("[data-inline-editor]").evaluate((node) => {
    const { right, top, height } = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(right - 3, top + height / 2));
  });
  expect(uncovered).toBe(true);

  await field.fill("25:99");
  // A changed draft is checked when it is saved; leaving never saves.
  await field.press("Enter");
  await expectErrorAt(page, field, "Enter a time from 00:00 to 23:59");
  await expect(field).toBeFocused();
  await field.press("Escape");
  await expect(starts).toBeFocused();
  expect(server.patches).toEqual([]);

  await starts.press("Enter");
  await field.fill("08:15");
  await field.press("Enter");
  await expect(starts).toHaveText("08:15");
  await expect(starts).toBeFocused();
  await undoButton(page).click();
  await expect(starts).toHaveText(before ?? "");
  expect(server.patches.at(-1)).toEqual({ startsAt: "2026-10-13T11:00:00Z" });

  server.failing = true;
  await starts.click();
  await field.fill("09:45");
  await field.press("Enter");
  await expect(field).toBeFocused();
  await expectLeavingAsks(page, field, "09:45");
});

// H59
test("arrows open texts, but only focus menus, dialogs and dates", async ({ page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "Keyboard scenario");
  await page.setViewportSize({ width: 1440, height: 900 });
  await openCells(page, programme);
  const row = page.getByRole("row").filter({ hasText: "Workshop 1" });
  await expect(row).toBeVisible();
  const columns = await row
    .locator("[data-schedule-cell]")
    .evaluateAll((cells) => cells.map((cell) => cell.getAttribute("data-schedule-column")));
  await row.getByRole("checkbox").first().focus();
  for (const column of columns.slice(1)) {
    await page.keyboard.press("ArrowRight");
    const focused = row.locator(`[data-schedule-column="${column}"] :focus`);
    await expect(focused).toBeVisible();
    await expect(page.getByRole("menu").or(page.getByRole("listbox"))).toHaveCount(0);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(row.locator("input[data-part=date]")).toHaveCount(0);
    if (await focused.evaluate((node) => node.matches("input"))) await focused.press("Escape");
  }
});

// H59
test("a publish date keeps its time and is not lost while half typed", async ({ page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "Keyboard scenario");
  const row = { ...activity(1, null), publishAt: "2026-10-01T07:30:00Z" };
  const server = await openCells(page, { ...programme, rows: [row] });
  const cell = page.locator('[data-schedule-column="publishAt"]');
  await cell.getByRole("button").click();
  const date = cell.locator("input[data-part=date]");
  await expect(date).toBeFocused();
  await expect(cell.locator("input[data-part=time]")).toBeInViewport({ ratio: 1 });
  const time = await cell.locator("input[data-part=time]").inputValue();
  await date.fill("2026-10-02");
  await cell.locator("input[data-part=time]").click();
  expect(server.patches).toEqual([]);
  await page.keyboard.press("Enter");
  await expect(cell.getByRole("button")).toBeFocused();
  expect(server.patches).toHaveLength(1);
  await cell.getByRole("button").click();
  await expect(cell.locator("input[data-part=time]")).toHaveValue(time);
  await cell.locator("input[data-part=time]").fill("");
  await page.keyboard.press("Enter");
  await expectErrorAt(page, date, "Complete the date and the time");
  expect(server.patches).toHaveLength(1);
});

// H59
test("cells are finger sized", async ({ page }, info) => {
  test.skip(!info.project.use.hasTouch, "Touch only");
  await openCells(page, programme);
  const cells = page.locator('[data-schedule-column] button[data-schedule-focusable="true"]');
  await expect(cells.first()).toBeVisible();
  for (const height of await cells.evaluateAll((nodes) =>
    nodes
      .filter((node) => node.getAttribute("role") !== "checkbox")
      .map((node) => node.getBoundingClientRect().height),
  ))
    expect(height).toBeGreaterThanOrEqual(44);
});
