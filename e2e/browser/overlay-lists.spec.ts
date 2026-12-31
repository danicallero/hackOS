import { expect, motionEnds, test } from "./fixtures";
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
    // The taller rows of a touch screen may need more than the window: then the list reaches its
    // margin and scrolls.
    const list = page.locator('[data-slot="select-content"]');
    const room = await list.evaluate((node) => {
      const rows = node.querySelector("[data-radix-select-viewport]");
      if (!rows) throw new Error("no list");
      return {
        scrolls: rows.scrollHeight > rows.clientHeight + 1,
        below: window.innerHeight - node.getBoundingClientRect().bottom,
      };
    });
    if (room.scrolls) expect(room.below).toBeCloseTo(8, 0);
    for (const [index, option] of (await page.getByRole("option").all()).entries()) {
      if (index > 0) await page.keyboard.press("ArrowDown");
      await expect(option).toBeFocused();
      await expect(option).toBeInViewport({ ratio: 0.99 });
      // Its arrows come and go with the scroll, and move the rows as they do.
      await expect
        .poll(() =>
          option.evaluate((node) => {
            const box = node.getBoundingClientRect();
            return node.contains(
              document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
            );
          }),
        )
        .toBe(true);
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
      // A loading button stays focusable, so it says it is off with aria-disabled.
      .locator(`[aria-haspopup=${popup}]:enabled, [role=combobox][aria-autocomplete=none]:enabled`)
      .and(page.locator(":not([aria-disabled=true])"));
    await expect(triggers.first()).toBeVisible();
    for (const trigger of await triggers.all()) {
      if (!(await trigger.isVisible())) continue;
      await trigger.click();
      const list = page.locator(`[data-slot=${content}]`);
      await expect(list).toBeVisible();
      const box = await list.evaluate((node) => {
        const { left, right } = node.getBoundingClientRect();
        // Popper places a list on whole pixels, so one of fractional width is off by up to a half.
        return {
          left: Math.round(left),
          right: Math.round(document.documentElement.clientWidth - right),
        };
      });
      expect(box.left, view).toBeGreaterThanOrEqual(8);
      expect(box.right, view).toBeGreaterThanOrEqual(8);
      await page.keyboard.press("Escape");
      await expect(list).toBeHidden();
    }
  }
});

// H72, H55: ComboboxShell is the reference. The multiple choice is measured with values chosen.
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
      await expect(page.locator("html")).toHaveAttribute("data-locale-ready", "true");
      // By attribute: an open select hides the page from roles.
      const field = page.locator("main [role=combobox]").first();
      // By keyboard: the pointer would draw the border of a hovered field.
      await field.press("ArrowDown");
      const list = page.locator(`[data-slot=${content}]`);
      await expect(list).toBeVisible();
      // Taken now, since hydration can replace the field.
      const trigger = await field.elementHandle();
      await motionEnds(trigger!);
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

// H72, H55
for (const view of ["entity-combobox", "timezone-picker"]) {
  test(`${view} opens on its current value and Enter keeps it`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    });
    await page.goto(`/design-system?view=${view}`);
    const field = page.getByRole("main").getByRole("combobox").first();
    await field.press("ArrowDown");
    const list = page.locator("[data-slot=combobox-content]");
    // Past the first screen of the list, so opening has to scroll to it.
    await list.getByRole("option").last().click();
    await expect(list).toBeHidden();
    const value = await field.textContent();
    const scroll = await page.evaluate(() => window.scrollY);

    await field.press("ArrowDown");
    const current = list.locator("[role=option][aria-selected=true]");
    await expect(current).toHaveCount(1);
    await expect(current).toBeInViewport({ ratio: 1 });
    await expect(list.getByRole("combobox")).toHaveAttribute(
      "aria-activedescendant",
      (await current.getAttribute("id")) ?? "",
    );
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await page.screenshot({
      path: info.outputPath(`${view}.png`),
      style: "nextjs-portal { visibility: hidden }",
    });
    await page.keyboard.press("Enter");
    await expect(list).toBeHidden();
    await expect(field).toHaveText(value ?? "");
  });
}
