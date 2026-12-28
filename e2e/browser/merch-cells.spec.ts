import { expectErrorAt, expectLeavingAsks, openCells, undoButton } from "./editable-cells-stub";
import { expect, test } from "./fixtures";

const merch = {
  url: "/sponsor-logistics?tab=merch",
  list: {
    path: "/api/sponsor-merch",
    body: (items: unknown[]) => ({ enterprises: [{ id: 5, name: "Demo Company" }], items }),
  },
  item: /^\/api\/enterprises\/5\/merch\/(\d+)$/,
  rows: [
    { id: 7, enterpriseId: 5, item: "Tote bag", location: "totebag", observations: "" },
    { id: 8, enterpriseId: 5, item: "Badges", location: "stand", observations: "Blue ones" },
  ],
};

// H72
test("merchandising cells keep the keyboard, explain a blank and undo one value", async ({
  page,
}, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "Keyboard scenario");
  const server = await openCells(page, merch);
  const table = page.getByRole("table");
  const cell = (name: string) => table.getByRole("button", { name, exact: true });
  const item = table.getByRole("textbox", { name: "Item", exact: true });

  await cell("Edit Item: Tote bag").click();
  await item.fill("");
  await item.press("Enter");
  await expectErrorAt(page, item, "This field is required");
  await item.press("Escape");
  await expect(cell("Edit Item: Tote bag")).toBeFocused();
  await page.keyboard.press("Enter");
  await item.press("Enter");
  await expect(cell("Edit Item: Tote bag")).toBeFocused();
  expect(server.patches).toEqual([]);

  await page.keyboard.press("Enter");
  await item.fill("Tote");
  await item.press("Tab");
  // Leaving never saves: the draft stays, with its Save and Cancel.
  await expect(item).toHaveValue("Tote");
  await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeVisible();
  expect(server.patches).toEqual([]);
  await item.press("Enter");
  await expect(cell("Edit Item: Tote")).toBeFocused();
  await page.keyboard.press("Tab");
  const location = table.getByRole("combobox").first();
  await expect(location).toBeFocused();
  await expect(location).toHaveAttribute("aria-expanded", "false");
  expect(server.patches).toEqual([{ item: "Tote" }]);
  await page.keyboard.press("s");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(location).toBeFocused();
  await page.keyboard.press("ArrowRight");
  const notes = table.getByRole("textbox", { name: "Observations", exact: true });
  await expect(notes).toBeFocused();
  await notes.press("Escape");

  await undoButton(page).click();
  await expect(cell("Edit Item: Tote bag")).toBeVisible();
  expect(server.patches.at(-1)).toEqual({ item: "Tote bag" });

  server.failing = true;
  await cell("Edit Item: Badges").click();
  await item.fill("Pins");
  await item.press("Enter");
  await expect(item).toBeFocused();
  await expectLeavingAsks(page, item, "Pins");
});

// H72
test("Escape in the phone panel cancels the edit before it closes the panel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const server = await openCells(page, merch);
  await page
    .getByRole("button", { name: /Tote bag/ })
    .first()
    .click();
  const panel = page.getByRole("dialog");
  const value = panel.getByRole("button", { name: "Edit Item: Tote bag" });
  await value.click();
  const item = panel.getByRole("textbox", { name: "Item", exact: true });
  await item.fill("Tote");
  await item.press("Escape");
  await expect(value).toBeFocused();
  expect(server.patches).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
});
