import { expect, shellUser, test } from "./fixtures";

test("challenge logistics remains accessible alongside the challenge list", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    const body =
      path === "/api/me"
        ? { ...shellUser, capabilities: ["sponsors:manage"] }
        : path === "/api/challenges"
          ? { challenges: [] }
          : path === "/api/enterprises"
            ? { enterprises: [] }
            : path === "/api/sponsor-pages/challenges"
              ? { shared: false }
              : { items: [], total: 0 };
    await route.fulfill({ json: body });
  });
  await page.goto("/challenges?view=logistics");
  await expect(page.getByRole("heading", { name: "Challenges", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Logistics", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await page.screenshot({ path: ".screenshots/challenge-logistics.png", fullPage: true });
});
