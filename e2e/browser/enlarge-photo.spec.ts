import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, motionEnds, shellUser, test } from "./fixtures";
import { setupJudging } from "./judging-helpers";

const PORTRAIT = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 64 64"><rect width="64" height="64" fill="#7c9cb5"/><path d="M8 64c0-15 10-22 24-22s24 7 24 22z" fill="#334155"/><circle cx="32" cy="26" r="13" fill="#e8b591"/></svg>`;

const photos = (page: Page) =>
  page.route("**/api/users/*/photo*", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: PORTRAIT }),
  );

async function openJudging(page: Page) {
  await setupJudging(page, {
    entry: {
      repo_members: [
        { userId: 11, name: "Ada", surname: "Lovelace", image: "/api/users/11/photo?v=1" },
        { userId: 12, name: "Grace", surname: "Hopper", image: null },
      ],
    },
  });
  await photos(page);
  await page.goto("/judging");
  const trigger = page.getByRole("button", { name: "Enlarge photo of Ada Lovelace" });
  await expect(trigger).toBeEnabled();
  return { trigger, large: page.getByRole("img", { name: "Ada Lovelace", exact: true }) };
}

test("a judge enlarges a member's photo with the pointer or the keyboard (H36)", async ({
  page,
}) => {
  const { trigger, large } = await openJudging(page);
  await expect(page.getByRole("button", { name: /^Enlarge photo of Grace/ })).toHaveCount(0);
  // The panel slides in as it opens; measured before that ends, the photo seems to move.
  await motionEnds(page);
  const place = await trigger.boundingBox();
  await trigger.hover();
  await expect(large).toBeVisible();
  await expect.poll(async () => (await large.boundingBox())?.width).toBe(80);
  await expect(large).toBeInViewport({ ratio: 1 });
  expect(await trigger.boundingBox()).toEqual(place);
  const gap = (await large.boundingBox())!.y - (place!.y + place!.height);
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(8);
  await large.hover();
  await page.waitForTimeout(400);
  await expect(large).toBeVisible();
  await page.mouse.move(2, 2);
  await expect(large).toHaveCount(0);

  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(large).toBeVisible();
  await expect(trigger).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(large).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test.describe("on a tablet", () => {
  test.use({ hasTouch: true });
  test("a tap shows the photo and the next one puts it away (H36)", async ({ page }) => {
    const { trigger, large } = await openJudging(page);
    await trigger.tap();
    await expect(large).toBeVisible();
    await page.waitForTimeout(600);
    await expect(large).toBeVisible();
    await trigger.tap();
    await expect(large).toHaveCount(0);
  });

  // A table row on a wide window, a phone row on a narrow one.
  for (const width of [1280, 390])
    test(`in a list the photo grows and the rest of the row opens the person at ${width}px (H22)`, async ({
      browserName,
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.route("**/api/**", async (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname === "/api/me/public-profile") return route.fallback();
        let body: unknown = { items: [], total: 0 };
        if (pathname === "/api/me") body = { ...shellUser, capabilities: [CAPABILITIES.ADMIN_ALL] };
        if (pathname === "/api/users")
          body = {
            users: [
              {
                id: 11,
                name: "Ada",
                surname: "Lovelace",
                email: "ada@example.com",
                emailVerified: true,
                visibleRoleName: "Participant",
                applicationStatus: null,
                badgeId: null,
                language: "en",
                shirtSize: "M",
                foodIntolerances: [],
                foodIntoleranceNotes: null,
                confirmedSpot: false,
                isTestAccount: false,
                image: "/api/users/11/photo?v=1",
                createdAt: "2026-10-01T12:00:00.000Z",
              },
            ],
            total: 1,
          };
        await route.fulfill({ json: body });
      });
      await photos(page);
      await page.addInitScript(() =>
        localStorage.setItem("hackos.cookie-notice.dismissed", "true"),
      );
      await page.goto("/users");
      const row = page.getByRole("link", { name: /^Ada Lovelace/ });
      const large = page.getByRole("img", { name: "Ada Lovelace", exact: true });
      await expect(row.locator('[data-slot="avatar-image"]')).toBeVisible();
      await expect(row.getByRole("button")).toHaveCount(0);
      await row.locator('[data-slot="avatar"]').tap();
      await expect(large).toBeVisible();
      await expect(page).toHaveURL(/\/users$/);
      await large.tap();
      await expect(large).toHaveCount(0);
      await expect(page).toHaveURL(/\/users$/);
      // Out of the row and back: after a tap, Firefox only counts as the keyboard's a focus that a key moved.
      const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
      await row.focus();
      await page.keyboard.press(`Shift+${tab}`);
      await page.keyboard.press(tab);
      await expect(row).toBeFocused();
      await expect(large).toBeVisible();
      await row.getByText("Ada Lovelace").tap();
      await expect(page).toHaveURL(/\/users\/11/, { timeout: 20_000 });
    });
});
