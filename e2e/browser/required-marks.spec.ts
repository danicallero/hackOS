import type { Page } from "@playwright/test";
import { skipCardHandover } from "./card-handover";
import { expect, test } from "./fixtures";

const marks = (page: Page) => page.locator("[data-auth-card] [data-slot=required-mark]:visible");
const required = (page: Page) =>
  page.locator("[data-auth-card] :is(input, button)[aria-required=true]:visible");

async function invite(page: Page, needs: { requireShirtSize: boolean; requireDietary: boolean }) {
  await page.route("**/api/invites/lookup**", (route) =>
    route.fulfill({
      json: {
        email: "invite@example.test",
        kind: "staff",
        reusable: false,
        roleNames: ["Mentor"],
        expired: false,
        ...needs,
      },
    }),
  );
  await page.route("**/api/public/food-intolerances", (route) =>
    route.fulfill({ json: { intolerances: [] } }),
  );
  await skipCardHandover(page);
  await page.goto("/claim-account?token=marks-test");
  const form = page.locator("main form");
  await form.locator('input[autocomplete="given-name"]').fill("Test");
  await form.locator('input[autocomplete="family-name"]').fill("Invite");
  await expect(marks(page)).toHaveCount(0);
  await form.locator("button[type=submit]").click();
  await form.locator('input[autocomplete="new-password"]').nth(0).fill("Secret123!");
  await form.locator('input[autocomplete="new-password"]').nth(1).fill("Secret123!");
  await expect(marks(page)).toHaveCount(0);
  await form.locator("button[type=submit]").click();
}

for (const [path, fields] of [
  ["/login", 2],
  ["/signup", 3],
  ["/forgot-password", 1],
  ["/reset-password?token=example", 2],
] as const)
  test(`${path} asks only for required fields, so it marks none (H1)`, async ({ page }) => {
    await page.goto(path);
    await expect(required(page)).toHaveCount(fields);
    await expect(marks(page)).toHaveCount(0);
  });

test("the marks are already hidden in the page the server sends (H1)", async ({ page }) => {
  // Blocked rather than turned off: WebKit on Linux answers nothing about a page without scripts.
  await page.route("**/*", (route) =>
    route.request().resourceType() === "script" ? route.abort() : route.fallback(),
  );
  await page.goto("/forgot-password");
  await expect(page.locator("[data-auth-card] [data-slot=required-mark]")).toHaveCount(1);
  await expect(marks(page)).toHaveCount(0);
});

test("an invitation step without optional fields marks none (H10)", async ({ page }) => {
  await invite(page, { requireShirtSize: true, requireDietary: false });
  await expect(required(page)).toHaveCount(1);
  await expect(marks(page)).toHaveCount(0);
});

test("an optional answer brings the marks back in its step only (H10)", async ({ page }) => {
  await invite(page, { requireShirtSize: true, requireDietary: true });
  await expect(page.getByRole("checkbox")).toBeVisible();
  await expect(marks(page)).toHaveCount(1);
});

test("the mark takes no room, so a field can become required in place", async ({ page }) => {
  await page.goto("/design-system?view=label");
  const label = page.locator("[data-slot=label][data-required] > span").first();
  const width = () => label.evaluate((element) => element.getBoundingClientRect().width);
  const marked = await width();
  await label.locator("[data-slot=required-mark]").evaluate((mark) => mark.parentElement?.remove());
  expect(await width()).toBeCloseTo(marked, 1);
});
