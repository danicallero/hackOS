import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

// H12/H25: a catalogue is searched from its toolbar and grows from the end of its list.
for (const tab of ["universities", "degrees", "intolerances"] as const) {
  test(`library ${tab} searches and adds from the end of the list`, async ({ page }) => {
    await page.route("**/api/**", async (route) => {
      if (new URL(route.request().url()).pathname === "/api/me/public-profile") {
        return route.fallback();
      }
      const url = new URL(route.request().url());
      let body: unknown = { items: [], total: 0 };
      if (url.pathname === "/api/me")
        body = { ...shellUser, capabilities: [CAPABILITIES.ADMIN_ALL] };
      if (["/api/public/universities", "/api/public/degrees"].includes(url.pathname)) {
        const key = url.pathname.endsWith("degrees") ? "degrees" : "universities";
        const entries = [
          { id: 1, name: "Alpha" },
          { id: 2, name: "Beta" },
        ];
        const query = url.searchParams.get("q")?.toLowerCase() ?? "";
        body = { [key]: entries.filter((entry) => entry.name.toLowerCase().includes(query)) };
      }
      if (url.pathname === "/api/public/food-intolerances")
        body = {
          intolerances: [
            { id: 1, label: { en: "Alpha", es: "Alpha", gl: "Alpha" }, description: null },
            { id: 2, label: { en: "Beta", es: "Beta", gl: "Beta" }, description: null },
          ],
        };
      await route.fulfill({ json: body });
    });
    await page.goto(`/settings/libraries?tab=${tab}`);
    const cookies = page.locator('aside[aria-labelledby="cookie-notice-title"]');
    await expect(cookies).toBeVisible();
    await cookies.locator("button").first().click();
    const panel = page.getByRole("main");
    const search = panel.getByRole("searchbox");
    const add = panel.getByRole("button", { name: /^Add (university|degree|intolerance)$/ });
    await expect(panel.getByText("Alpha", { exact: true }).first()).toBeVisible();
    const searchBounds = await search.boundingBox();
    const lastRowBounds = await panel.getByText("Beta", { exact: true }).first().boundingBox();
    const addBounds = await add.boundingBox();
    expect(searchBounds).not.toBeNull();
    expect(lastRowBounds).not.toBeNull();
    expect(addBounds).not.toBeNull();
    if (searchBounds && lastRowBounds && addBounds) {
      expect(lastRowBounds.y).toBeGreaterThan(searchBounds.y + searchBounds.height);
      expect(addBounds.y).toBeGreaterThan(lastRowBounds.y + lastRowBounds.height);
    }
    await page.screenshot({
      path: `artifacts/settings/library-${tab}-${test.info().project.name}.png`,
      fullPage: true,
    });
    await search.fill("alpha");
    await expect(panel.getByText("Beta", { exact: true })).toHaveCount(0);
    await panel.getByRole("button", { name: "Clear search", exact: true }).click();
    await expect(search).toBeFocused();
    await expect(panel.getByText("Beta", { exact: true }).first()).toBeVisible();
    await add.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
}
