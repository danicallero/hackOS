import { expect, test } from "./fixtures";
import { openSponsorTalks } from "./sponsor-talks-stub";

const companies = Array.from({ length: 8 }, (_, i) => ({
  id: i + 1,
  name: i === 0 ? "Axencia para a Modernización Tecnolóxica de Galicia" : `Company ${i + 1}`,
  activities: [],
}));

// H68
for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`list in a short dialog is not squeezed at ${size.width}px`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(size);
    await openSponsorTalks(page, {
      "/api/schedule/sponsor-slots": {
        references: [],
        activities: [],
        slots: [
          {
            id: 1,
            startsAt: "2027-02-27T10:00:00.000Z",
            endsAt: "2027-02-27T11:00:00.000Z",
            location: null,
            claimedBy: null,
            content: null,
          },
        ],
      },
      "/api/schedule/1/assignment-options": { companies, emptyContent: null },
    });
    await page.getByRole("button", { name: /Free/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox").click();
    await page.screenshot({ path: info.outputPath("overlay-list.png") });
    for (const option of await page.getByRole("option").all()) {
      await expect(option).toBeInViewport({ ratio: 1 });
      expect(
        await option.evaluate((node) => {
          const box = node.getBoundingClientRect();
          return node.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          );
        }),
      ).toBe(true);
    }
    await expect(page.getByRole("option")).toHaveCount(companies.length + 1);
    await page.getByRole("option", { name: "Company 8", exact: true }).click();
    await expect(dialog.getByRole("combobox").first()).toContainText("Company 8");
  });
}

test("a long value in a select ends in an ellipsis and a short one starts at the left edge", async ({
  page,
}) => {
  await page.goto("/design-system?view=select");
  const value = (text: string | RegExp) =>
    page.getByRole("combobox").filter({ hasText: text }).locator("[data-slot=select-value]");
  const long = value(/^(Elige una fecha|Pick a date|Escolle unha data)/).first();
  await expect(long).toBeVisible();
  expect(
    await long.evaluate((node) => {
      const style = getComputedStyle(node);
      return {
        cut: node.scrollWidth > node.clientWidth,
        overflow: style.textOverflow,
        // A flex container clips its text without the ellipsis.
        flex: style.display.includes("flex"),
      };
    }),
  ).toEqual({ cut: true, overflow: "ellipsis", flex: false });
  await expect(value("Mentor").first()).toHaveCSS("text-align", "left");
});

test("menus and lists keep a margin from the edges of a phone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [view, popup, content] of [
    ["more-menu", "menu", "dropdown-menu-content"],
    ["split-button", "menu", "dropdown-menu-content"],
    ["select", "listbox", "select-content"],
  ]) {
    await page.goto(`/design-system?view=${view}`);
    const triggers = page
      .getByRole("main")
      .locator(`[aria-haspopup=${popup}]:enabled, [role=combobox][aria-autocomplete=none]:enabled`);
    await expect(triggers.first()).toBeVisible();
    for (const trigger of await triggers.all()) {
      if (!(await trigger.isVisible())) continue;
      await trigger.click();
      const list = page.locator(`[data-slot=${content}]`);
      await expect(list).toBeVisible();
      const box = await list.evaluate((node) => {
        const { left, right } = node.getBoundingClientRect();
        return { left, right: document.documentElement.clientWidth - right };
      });
      expect(box.left, view).toBeGreaterThanOrEqual(8);
      expect(box.right, view).toBeGreaterThanOrEqual(8);
      await page.keyboard.press("Escape");
      await expect(list).toBeHidden();
    }
  }
});

// H72, H55: the numbers come from ComboboxShell, the reference of every field that opens a list.
for (const width of [390, 1280]) {
  test(`every field that opens a list matches the combobox at ${width}px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 900 });
    const measured: Record<string, unknown> = {};
    for (const [view, content] of [
      ["entity-combobox", "combobox-content"],
      ["select", "select-content"],
      ["multi-select", "combobox-content"],
    ] as const) {
      await page.goto(`/design-system?view=${view}`);
      const field = page.getByRole("main").getByRole("combobox").first();
      // An open select hides the page from roles.
      const trigger = await field.elementHandle();
      await field.click();
      const list = page.locator(`[data-slot=${content}]`);
      await expect(list).toBeVisible();
      // The pointer would draw the border of a hovered field.
      await page.mouse.move(0, 0);
      measured[view] = await list.evaluate((node, control) => {
        const box = node.getBoundingClientRect();
        const anchor = control!.getBoundingClientRect();
        const caret = control!.querySelector("svg")!.getBoundingClientRect();
        const row = node.querySelector("[role=option]")!;
        const style = getComputedStyle(control!);
        return {
          height: anchor.height,
          caret: Math.round(anchor.right - caret.right),
          border: style.borderColor,
          cursor: style.cursor,
          left: Math.round(box.left - anchor.left),
          right: Math.round(box.right - anchor.right),
          row: getComputedStyle(row).minHeight,
          inset: Math.round(row.getBoundingClientRect().left - box.left),
        };
      }, trigger);
    }
    expect(measured.select).toEqual(measured["entity-combobox"]);
    expect(measured["multi-select"]).toEqual(measured["entity-combobox"]);
  });
}

test("choosing values never changes the height of the field", async ({ page }) => {
  await page.goto("/design-system?view=multi-select");
  const field = page.getByRole("main").getByRole("combobox").first();
  const empty = (await field.boundingBox())!.height;
  await field.click();
  for (const option of (await page.getByRole("option").all()).slice(0, 5)) await option.click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("main").locator("[data-slot=multi-select-value]")).not.toHaveCount(0);
  expect((await field.boundingBox())!.height).toBe(empty);
});
