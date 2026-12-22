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
  const value = (text: string) =>
    page.getByRole("combobox").filter({ hasText: text }).locator("[data-slot=select-value]");
  const long = value("A value long enough").first();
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
