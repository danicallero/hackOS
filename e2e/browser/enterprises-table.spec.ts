import { expect, test } from "./fixtures";
import { stubSponsorManager } from "./sponsor-manager-fixture";

const enterprise = (id: number, name: string, overrides = {}) => ({
  id,
  name,
  website: `https://${name.toLowerCase()}.example.com`,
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
  ...overrides,
});

test.beforeEach(async ({ page }) => {
  await stubSponsorManager(page, async (route, path) => {
    if (path === "/api/enterprises")
      return route.fulfill({
        json: { enterprises: [enterprise(1, "Acme"), enterprise(2, "Globex")] },
      });
    return route.fulfill({ json: {} });
  });
});

test("dragging an enterprise by keyboard saves the tier's order (H45)", async ({ page }) => {
  const orders: unknown[] = [];
  await page.route("**/api/enterprises/reorder", (route) => {
    orders.push(route.request().postDataJSON());
    return route.fulfill({ json: { ids: [2, 1] } });
  });
  await page.goto("/enterprises");
  await page.getByRole("radio", { name: "By priority" }).check({ force: true });
  const handle = page.getByRole("button", { name: "Drag to reorder Globex" });
  await handle.press("Space");
  await expect(page.getByText(/Draggable item 2 was moved over/)).toBeAttached();
  await handle.press("ArrowUp");
  await expect(page.getByText(/moved over droppable area 1\b/)).toBeAttached();
  await handle.press("Space");
  await expect.poll(() => orders).toEqual([{ ids: [2, 1], priority: 1 }]);
});

test("the enterprises table never scrolls sideways (H43)", async ({ page }) => {
  for (const width of [390, 1100, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/enterprises");
    const name = page.getByRole("link", { name: "Globex", exact: true });
    await expect(name).toBeVisible();
    const actions = page.getByRole("button", { name: "Actions for Globex" });
    await expect(actions).toBeInViewport({ ratio: 1 });
  }
});
