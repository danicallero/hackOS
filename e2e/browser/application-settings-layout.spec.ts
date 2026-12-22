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
                open_at: null,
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
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toHaveValue("Participant form");
  await page.screenshot({ path: ".screenshots/application-settings-full.png", fullPage: true });
  await name.fill("Draft name");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name: "Late submissions" })
    .click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(name).toHaveValue("Draft name");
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
  await expect(page.getByRole("heading", { name: "Participant form" }).locator("..")).toContainText(
    "Open",
  );
});
