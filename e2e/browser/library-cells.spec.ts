import { expectErrorAt, expectLeavingAsks, openCells, undoButton } from "./editable-cells-stub";
import { expect, test } from "./fixtures";

// H12, H25
test("a catalogue name is edited, explained, undone and guarded in its cell", async ({
  page,
}, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "Keyboard scenario");
  const server = await openCells(page, {
    url: "/settings/libraries?tab=universities",
    list: { path: "/api/universities", body: (rows) => ({ universities: rows }) },
    item: /^\/api\/universities\/(\d+)$/,
    rows: [
      { id: 1, name: "Alpha", usage: 0 },
      { id: 2, name: "Beta", usage: 0 },
    ],
  });
  const cell = (name: string) => page.getByRole("button", { name: `Edit Name: ${name}` });
  const field = page.getByRole("textbox", { name: "Name", exact: true });
  const row = page.getByRole("row").filter({ hasText: "Beta" });

  await cell("Alpha").click();
  const below = (await row.boundingBox())?.y;
  await field.fill("");
  await field.press("Enter");
  await expectErrorAt(page, field, "This field is required");
  expect((await row.boundingBox())?.y).toBeCloseTo(below ?? 0, 0);
  await expect(field).toBeFocused();
  await field.press("Escape");
  await expect(cell("Alpha")).toBeFocused();

  await cell("Alpha").press("Enter");
  await field.press("Enter");
  await expect(cell("Alpha")).toBeFocused();
  expect(server.patches).toEqual([]);

  await cell("Alpha").press("Enter");
  await field.fill("Alpha One");
  await field.press("Tab");
  // Leaving never saves: the draft stays, with its Save and Cancel.
  await expect(field).toHaveValue("Alpha One");
  await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeVisible();
  expect(server.patches).toEqual([]);
  await field.press("Enter");
  await expect(cell("Alpha One")).toBeFocused();
  await cell("Beta").click();
  await field.fill("Beta Two");
  await field.press("Enter");
  await expect(cell("Beta Two")).toBeFocused();
  await expect(undoButton(page)).toHaveCount(1);
  await undoButton(page).click();
  await expect(cell("Beta")).toBeVisible();
  await expect(cell("Alpha One")).toBeVisible();

  server.failing = true;
  await cell("Beta").click();
  await field.fill("Bad");
  await field.press("Enter");
  await expect(field).toBeFocused();
  await expectLeavingAsks(page, field, "Bad");
});
