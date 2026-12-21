import { expect, shellUser, test } from "./fixtures";

test("staff challenges have one list, with coordination in the sponsor portal", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    const body =
      path === "/api/me"
        ? { ...shellUser, capabilities: ["sponsors:manage"] }
        : path === "/api/challenges"
          ? { challenges: [] }
          : { items: [], total: 0 };
    await route.fulfill({ json: body });
  });
  await page.goto("/challenges");
  await expect(page.getByRole("heading", { name: "Challenges", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Logistics", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "All", exact: true })).toHaveCount(0);
});
