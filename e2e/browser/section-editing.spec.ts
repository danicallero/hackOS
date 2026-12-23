import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

async function serve(page: Page, routes: Record<string, unknown>) {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/realtime/stream") return route.fallback();
    if (path in routes) return route.fulfill({ json: routes[path] });
    if (path === "/api/me/public-profile") return route.fallback();
    return route.fulfill({ json: {} });
  });
}

/** #935 */
for (const width of [390, 1280]) {
  test(`a contact note is written in its row at ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 800 });
    const entry = {
      id: 1,
      kind: "person",
      starred: false,
      note: null as string | null,
      createdAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-10T10:00:00.000Z",
      person: {
        userId: 41,
        displayName: "Ada Applicant",
        photoUrl: null,
        headline: "Builds robots",
        locationNote: null,
        projects: [],
        challenges: [],
      },
      sponsor: null,
    };
    await serve(page, {
      "/api/me": { ...shellUser, capabilities: [CAPABILITIES.USERS_READ] },
      "/api/me/diary": { items: [entry] },
      "/api/public/challenges": { items: [] },
    });
    const saved: unknown[] = [];
    await page.route("**/api/me/diary/1", (route) => {
      saved.push(route.request().postDataJSON());
      return route.fulfill({ json: { ...entry, note: "Met at lunch" } });
    });
    await page.goto("/people");
    const menu = page.getByRole("button", { name: "Actions for Ada Applicant" });
    await menu.click();
    await page.getByRole("menuitem", { name: "Add note" }).click();
    const field = page.getByRole("textbox", { name: "Note", exact: true });
    await expect(field).toBeFocused();
    await field.fill("Met at lunch");
    await page.mouse.click(width - 5, 780);
    await field.click();
    await expect(field).toHaveValue("Met at lunch");
    await expect(page).toHaveURL(/\/people$/);
    await page.screenshot({ path: info.outputPath(`contact-note-${width}.png`) });
    await page.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(field).toBeHidden();
    await expect(page.getByText("Met at lunch").filter({ visible: true })).toBeVisible();
    await expect(menu).toBeFocused();
    expect(saved).toEqual([{ note: "Met at lunch" }]);
  });
}
