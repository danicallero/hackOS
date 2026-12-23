import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";
import { stubSponsorManager } from "./sponsor-manager-fixture";

const person = (id: number, name: string) => ({ id, name, surname: "Example" });
const report = (id: number, name: string) => ({
  id,
  kind: "project",
  reason: "spam",
  details: "The page only links to a shop.",
  status: "open",
  createdAt: "2027-02-27T10:00:00Z",
  reporter: person(id, "Ana"),
  project: { id, name },
  person: null,
});
const enterprise = (id: number, name: string) => ({
  id,
  name,
  website: null,
  logo_url: null,
  logo_negative_url: null,
  description: null,
  description_i18n: null,
  priority: 1,
  kind: "sponsor",
  position: id,
  visibility: "visible",
  available_from: null,
  director_id: null,
  stand_scannable: false,
  created_at: "2026-01-01T00:00:00.000Z",
});

async function stubReports(page: Page) {
  await stubSponsorManager(page, (route, path) =>
    route.fulfill({
      json:
        path === "/api/content-reports"
          ? { items: [report(1, "Neural Beans"), report(2, "Paper Planes")], total: 2 }
          : {},
    }),
  );
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { ...shellUser, capabilities: [CAPABILITIES.PROJECTS_EDIT] } }),
  );
}

test("a phone inbox opens on the item's title and the phone's back returns to its row (H55)", async ({
  page,
}) => {
  await stubReports(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/reports");
  const row = page.getByRole("button", { name: /Paper Planes/ });
  await row.click();
  await expect(page).toHaveURL(/[?&]item=2/);
  await expect(page.getByRole("heading", { name: "Paper Planes" })).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/\/reports$/);
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
});

test("an inbox link opens its item (H55)", async ({ page }) => {
  await stubReports(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/reports?item=2");
  await expect(page.getByRole("heading", { name: "Paper Planes" })).toBeVisible();
  await page.getByRole("button", { name: /Neural Beans/ }).click();
  await expect(page).toHaveURL(/[?&]item=1/);
});

test("clearing a selection from its bar moves the focus to the search (H55)", async ({ page }) => {
  await stubSponsorManager(page, (route, path) =>
    route.fulfill({
      json:
        path === "/api/enterprises"
          ? { enterprises: [enterprise(1, "Acme"), enterprise(2, "Globex")] }
          : {},
    }),
  );
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/enterprises");
  await page.getByRole("checkbox", { name: "Select Acme" }).click();
  await expect(page.getByRole("row", { name: /Acme/ })).toHaveAttribute("data-state", "selected");
  await expect(page.getByRole("checkbox", { name: "Select all" })).toBeChecked({
    indeterminate: true,
  });
  await page.getByRole("button", { name: /clear/i }).click();
  await expect(page.getByRole("searchbox")).toBeFocused();
});
