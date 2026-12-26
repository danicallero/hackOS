import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, test } from "./fixtures";
import { expectPanelLevel } from "./record-alignment";
import { stubRolesPage } from "./roles-page";

// H8
test.beforeEach(({ page }) =>
  stubRolesPage(page, ["Organizer", "Judging Team", "Volunteer"], {
    capabilities: [CAPABILITIES.USERS_READ],
  }),
);

test("the panel is level with the list, follows the pointer and pressing opens the role", async ({
  page,
}) => {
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

test("a role's details are level with every tab", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const tab of ["capabilities", "members", "grantRules"]) {
    await page.goto(`/permissions/1?tab=${tab}`);
    await expect(page.getByRole("region", { name: "Role details" })).toBeVisible();
    await expectPanelLevel(page, tab);
  }
});
