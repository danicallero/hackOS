import type { Locator } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, test } from "./fixtures";
import { stubRolesPage } from "./roles-page";

// H8
test.beforeEach(({ page }) =>
  stubRolesPage(page, ["Organizer", "Judging Team", "Volunteer"], {
    capabilities: [CAPABILITIES.USERS_READ],
  }),
);

test("the panel is level with the list, follows the pointer and pressing opens the role", async ({
  page,
}, info) => {
  test.skip(Boolean(info.project.use.hasTouch), "Without a pointer to follow there is no panel");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/permissions");
  const panel = page.getByRole("region", { name: "Role details" });
  await expect(panel.getByRole("heading", { name: "Organizer" })).toBeVisible();

  const [list, detail] = await page.locator("[data-slot=list-preview]").evaluate((root) =>
    [...root.children].map((column) => {
      const head = (column.firstElementChild as HTMLElement).getBoundingClientRect();
      return { top: head.top, bottom: head.bottom, width: head.width };
    }),
  );
  expect(detail).toEqual(list);

  const row = page.getByRole("link", { name: /^Judging Team/ });
  await row.hover();
  await expect(panel.getByRole("heading", { name: "Judging Team" })).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/\/permissions\/2$/);
});

test("a phone has no panel and reads the summary in the row", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/permissions");
  const row = page.getByRole("link", { name: /^Judging Team/ });
  await expect(row).toBeVisible();
  await expect(page.getByRole("region", { name: "Role details" })).toBeHidden();
  const summary = row.locator(".type-meta").first();
  expect((await summary.boundingBox())?.width).toBeGreaterThan(100);
});

for (const members of [[11], [11, 12, 13]])
  test(`a role's first property is level with the first row, ${members.length} members`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await stubRolesPage(page, ["Organizer"], {
      capabilities: [CAPABILITIES.USERS_READ],
      members,
    });
    const properties = page.getByRole("region", { name: "Properties" });
    const middle = async (locator: Locator) => {
      const box = await locator.boundingBox();
      if (!box) throw new Error("not rendered");
      return box.y + box.height / 2;
    };
    const expectLevel = async (row: Locator) =>
      expect(async () => {
        const property = await middle(properties.locator("dt").first());
        expect(Math.abs((await middle(row)) - property)).toBeLessThanOrEqual(2);
      }).toPass({ timeout: 10_000 });

    await page.goto("/permissions/1");
    await expectLevel(page.locator("[data-slot=collapsible-trigger]").first());
    await page.goto("/permissions/1?tab=members");
    const person = page.getByRole("link", { name: "Person 11 Example" });
    await expectLevel(person);
    await page.getByRole("checkbox").first().click();
    await expect(page.getByRole("button", { name: "Clear selection" })).toBeVisible();
    await expectLevel(person);
    await page.getByRole("button", { name: "Clear selection" }).click();
    await expect(page.getByRole("checkbox").first()).toBeFocused();
  });
