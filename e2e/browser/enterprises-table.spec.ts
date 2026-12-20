import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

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
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, capabilities: [CAPABILITIES.SPONSORS_MANAGE] },
      });
    if (path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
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
  await page.getByRole("tab", { name: "By priority" }).click();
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
    const row = page.getByRole("row").filter({ has: name });
    const actions =
      width < 768
        ? page.getByRole("button", { name: "Actions for Globex" })
        : row.getByRole("button", { name: "More actions" });
    await expect(actions).toBeInViewport({ ratio: 1 });
  }
});
