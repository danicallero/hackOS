import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

test("application settings protect a draft when switching sections", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    const data =
      path === "/api/me"
        ? {
            ...shellUser,
            capabilities: [CAPABILITIES.APPLICATIONS_MANAGE, CAPABILITIES.APPLICATIONS_DECIDE],
          }
        : path === "/api/roles"
          ? []
          : path === "/api/applications/1"
            ? {
                id: 1,
                name: "Participant form",
                template: [],
                sections: [],
                grants_role_ids: [],
                description: null,
                // Only an exception gets a badge; an open form has none.
                open_at: "2099-01-01T00:00:00Z",
                close_at: null,
                capacity: 100,
                confirmation_window_hours: 48,
                ask_shirt_size: false,
                ask_food_intolerances: false,
                waitlist_enabled: false,
                current_form_version: 1,
                has_confirmed_responses: false,
              }
            : {};
    await route.fulfill({ json: data });
  });
  await page.goto("/applications/1?tab=settings");
  await expect(page.getByRole("button", { name: "Name: Participant form" })).toBeVisible();
  const description = page.getByRole("textbox", { name: "Description", exact: true });
  await page.screenshot({ path: ".screenshots/application-settings-full.png", fullPage: true });
  await description.fill("Draft text");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name: "Late submissions" })
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(description).toHaveValue("Draft text");
  await page.screenshot({ path: ".screenshots/application-settings.png" });
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name: "Late submissions" })
    .click();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(
    page
      .getByRole("navigation", { name: "Settings" })
      .getByRole("link", { name: "Late submissions" }),
  ).toHaveAttribute("aria-current", "page");
  // docs/design/ui-standard.md §3: the status sits on the title's line, 16 px after its last word.
  const status = page.locator("[data-slot=page-header] [data-slot=status-badge]");
  await expect(status).toHaveText("Scheduled");
  const title = page.getByRole("heading", { level: 1 });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // The title may wrap, so the gap is measured from its last line.
    const name = await title.evaluate((heading) => [...heading.getClientRects()].at(-1)!.toJSON());
    const mark = await status.boundingBox();
    if (!mark) throw new Error("The header has no status");
    expect(mark.x - (name.x + name.width)).toBeCloseTo(16, 0);
    expect(Math.abs(mark.y + mark.height / 2 - (name.y + name.height / 2))).toBeLessThan(4);
  }
});
