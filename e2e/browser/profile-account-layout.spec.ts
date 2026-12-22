import { expect, shellUser, test } from "./fixtures";

test("account includes preferences and keeps the legacy link", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    const body =
      path === "/api/me"
        ? {
            ...shellUser,
            image: null,
            dni: null,
            badgeId: null,
            foodIntolerances: [],
            foodIntoleranceNotes: null,
            shirtSize: null,
            dietaryLocked: false,
            dietaryConfirmedAt: null,
            hasEventAccess: true,
          }
        : path === "/api/public/food-intolerances"
          ? { intolerances: [] }
          : path === "/api/public/shirt-sizes"
            ? { sizes: [] }
            : path === "/api/auth/list-sessions"
              ? []
              : path === "/api/me/certificates"
                ? {
                    settings: {
                      minHours: null,
                      minReviewHours: null,
                      awardHours: null,
                      issuerName: "GPUL",
                    },
                    eligibility: {
                      hours: 0,
                      certifiedHours: null,
                      eligible: false,
                      reviewRequired: false,
                      reason: "not_available",
                      approval: null,
                    },
                    types: [],
                    certificates: [],
                  }
                : path === "/api/me/ticket"
                  ? { ticketToken: null, badgeId: null }
                  : { items: [], total: 0 };
    await route.fulfill({ json: body });
  });
  await page.goto("/settings/profile?tab=preferences");
  await expect(page.getByText("Language", { exact: true }).first()).toBeVisible();
  if ((page.viewportSize()?.width ?? 0) >= 1024)
    await expect(page.getByRole("link", { name: "Account", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
  else
    await expect(
      page.getByRole("heading", { level: 1, name: "Account", exact: true }),
    ).toBeVisible();
  await page.screenshot({ path: ".screenshots/account.png", fullPage: true });
  await page.goto("/settings/profile?tab=wallet");
  await expect(page.getByRole("heading", { name: "Ticket", exact: false }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "This page couldn't load" })).toHaveCount(0);
  await page.screenshot({ path: ".screenshots/wallet.png", fullPage: true });
});
