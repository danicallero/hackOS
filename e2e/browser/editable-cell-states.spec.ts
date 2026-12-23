import type { Locator, Page } from "@playwright/test";
import { openCells } from "./editable-cells-stub";
import { expect, test } from "./fixtures";

const LONG = "A place name that cannot possibly fit in this narrow column of the sheet";
const activity = (id: number, location: string) => ({
  id,
  title: `Workshop ${id}`,
  description: null,
  location,
  type: "workshop",
  startsAt: `2026-10-13T1${id}:00:00Z`,
  endsAt: `2026-10-13T1${id}:30:00Z`,
  visibility: "hidden",
  publishAt: null,
  audiences: [],
  notes: null,
  owners: [],
  primaryLanguage: "en",
  titleI18n: {},
  descriptionI18n: {},
});
const schedule = {
  url: "/schedule",
  list: { path: "/api/schedule", body: (items: unknown[]) => ({ items }) },
  item: /^\/api\/schedule\/(\d+)$/,
  rows: [activity(1, "Main hall"), activity(2, LONG)],
};
const merch = {
  url: "/sponsor-logistics?tab=merch",
  list: {
    path: "/api/sponsor-merch",
    body: (items: unknown[]) => ({ enterprises: [{ id: 5, name: "Demo Company" }], items }),
  },
  item: /^\/api\/enterprises\/5\/merch\/(\d+)$/,
  rows: [
    { id: 7, enterpriseId: 5, item: "Tote bag", location: "totebag", observations: LONG },
    { id: 8, enterpriseId: 5, item: "Badges", location: "stand", observations: "Blue ones" },
  ],
};

const cellOf = (control: Locator) =>
  control.locator('xpath=ancestor-or-self::*[@data-slot="table-cell"]');

/** The frame is a pseudo-element, so its size is read from the style of the element that draws it. */
async function frameOf(cell: Locator) {
  return cell.evaluate((node) => {
    const owner = node.querySelector(".cell-editor, .cell-control");
    const table = node.closest('[data-slot="table-container"]');
    if (!owner || !table) throw new Error("no editable cell");
    const style = getComputedStyle(owner, "::before");
    const box = (owner.matches("[data-line]") ? owner : node).getBoundingClientRect();
    const clip = table.getBoundingClientRect();
    const width = Number.parseFloat(style.width);
    const height = Number.parseFloat(style.height);
    return {
      gaps: [box.width - width, box.height - height],
      sides: [style.top, style.right, style.bottom, style.left],
      line: style.borderTopColor,
      fill: style.backgroundColor,
      cut: Math.max(clip.left - box.left, box.right - clip.right),
      widerThanCell: box.width - node.getBoundingClientRect().width,
    };
  });
}

function expectWholeFrame(frame: Awaited<ReturnType<typeof frameOf>>) {
  expect(frame.sides).toEqual(["1px", "1px", "1px", "1px"]);
  // The hairlines between rows belong to the table, so a cell is up to 1px taller than its frame.
  for (const gap of frame.gaps) {
    expect(gap).toBeGreaterThanOrEqual(1.5);
    expect(gap).toBeLessThanOrEqual(3.5);
  }
  expect(frame.cut).toBeLessThanOrEqual(0.5);
}

/** The bounds of what is painted in the cell, inside its frame. */
async function inkOf(page: Page, cell: Locator) {
  await page.mouse.move(2, 2);
  const box = await cell.boundingBox();
  if (!box) throw new Error("not rendered");
  const clip = { x: box.x + 4, y: box.y + 4, width: box.width - 8, height: box.height - 8 };
  const image = (await page.screenshot({ clip, animations: "disabled" })).toString("base64");
  return page.evaluate(async (source) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${source}`)).blob(),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    const ink = { left: bitmap.width, top: bitmap.height, right: 0, bottom: 0 };
    for (let index = 0; index < data.length; index += 4) {
      if (Math.abs(data[index] - data[0]) < 90) continue;
      const x = (index / 4) % bitmap.width;
      const y = Math.floor(index / 4 / bitmap.width);
      ink.left = Math.min(ink.left, x);
      ink.right = Math.max(ink.right, x);
      ink.top = Math.min(ink.top, y);
      ink.bottom = Math.max(ink.bottom, y);
    }
    return ink;
  }, image);
}

async function expectSteadyText(page: Page, control: Locator, field: Locator) {
  const cell = cellOf(control);
  const closed = await inkOf(page, cell);
  expect(closed.right).toBeGreaterThan(closed.left);
  await control.click();
  await expect(field).toBeFocused();
  const opened = await inkOf(page, cellOf(field));
  for (const side of ["left", "top", "right", "bottom"] as const)
    expect(Math.abs(opened[side] - closed[side]), side).toBeLessThanOrEqual(1);
  const frame = await frameOf(cellOf(field));
  expectWholeFrame(frame);
  expect(frame.fill).toBe(
    await page.locator("body").evaluate((node) => getComputedStyle(node).backgroundColor),
  );
}

test.beforeEach(async ({ page }, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "Mouse and keyboard scenario");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
});

// H72
for (const theme of ["light", "dark"] as const)
  test(`a merchandising cell becomes its own field, ${theme}`, async ({ page }) => {
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    await page.emulateMedia({ colorScheme: theme });
    await openCells(page, merch);
    const table = page.getByRole("table");
    const button = (name: string) => table.getByRole("button", { name, exact: true });
    const field = (name: string) => table.getByRole("textbox", { name, exact: true });
    await expectSteadyText(page, button("Edit Item: Tote bag"), field("Item"));
    await field("Item").press("Escape");
    await expectSteadyText(page, button("Edit Observations: Blue ones"), field("Observations"));
    await field("Observations").press("Escape");

    const choice = table.getByRole("combobox").last();
    await choice.click();
    const opened = page.locator('[role="combobox"][aria-expanded="true"]');
    expectWholeFrame(await frameOf(cellOf(opened)));
    const [cell, list] = [
      await cellOf(opened).boundingBox(),
      await page.getByRole("listbox").boundingBox(),
    ];
    expect(list?.x).toBeCloseTo(cell?.x ?? 0, 0);
    expect(list?.y).toBeGreaterThanOrEqual((cell?.y ?? 0) + (cell?.height ?? 0));
  });

// H72
test("the pointer draws one line on the cell and no second fill", async ({ page }) => {
  await openCells(page, merch);
  const control = page.getByRole("button", { name: "Edit Item: Badges", exact: true });
  const rest = await frameOf(cellOf(control));
  await control.hover();
  const hovered = await frameOf(cellOf(control));
  expectWholeFrame(hovered);
  expect(hovered.line).not.toBe(rest.line);
  expect(hovered.fill).toBe("rgba(0, 0, 0, 0)");
  expect(await control.evaluate((node) => getComputedStyle(node).backgroundColor)).toBe(
    "rgba(0, 0, 0, 0)",
  );
});

// H59
test("a programme field fills its cell and grows only for a long text", async ({ page }) => {
  await openCells(page, schedule);
  const row = (id: number) => page.getByRole("row").filter({ hasText: `Workshop ${id}` });
  const place = (id: number) => row(id).getByRole("textbox", { name: "Location", exact: true });
  const starts = row(1).getByRole("button", { name: /^Edit Starts:/ });
  await expectSteadyText(
    page,
    starts,
    row(1).getByRole("textbox", { name: "Starts", exact: true }),
  );
  await page.keyboard.press("Escape");

  await row(1)
    .getByRole("button", { name: /^Edit Location:/ })
    .click();
  expect(Math.abs((await frameOf(cellOf(place(1)))).widerThanCell)).toBeLessThanOrEqual(0.5);
  await place(1).press("Escape");
  await row(2)
    .getByRole("button", { name: /^Edit Location:/ })
    .click();
  expectWholeFrame(await frameOf(cellOf(place(2))));
});

// H59
test("a tooltip appears only for a text that is cut", async ({ page }) => {
  await openCells(page, schedule);
  const place = (id: number) =>
    page
      .getByRole("row")
      .filter({ hasText: `Workshop ${id}` })
      .getByRole("button", { name: /^Edit Location:/ });
  await place(1).hover();
  await expect(place(1)).not.toHaveAttribute("title");
  await place(2).hover();
  await expect(place(2)).toHaveAttribute("title", LONG);
});

// H59
test("a focused programme cell stops beside the frozen columns", async ({ page }) => {
  await openCells(page, schedule);
  const row = page.getByRole("row").filter({ hasText: "Workshop 1" });
  const cell = (id: string) => row.locator(`[data-schedule-column="${id}"]`);
  await row.locator('[data-slot="table-cell"]').last().getByRole("button").first().focus();
  await cell("location").getByRole("button").focus();
  const [frozen, focused] = [
    await row.locator('[data-slot="table-cell"]').nth(3).boundingBox(),
    await cell("location").boundingBox(),
  ];
  expect(focused?.x).toBeGreaterThanOrEqual((frozen?.x ?? 0) + (frozen?.width ?? 0) - 1);
});
