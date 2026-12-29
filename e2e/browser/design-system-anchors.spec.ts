import { expect, shellUser, test } from "./fixtures";

const LINKS = [
  ["colour", "pairs"],
  ["writing", "ai-tone"],
  ["button", "states"],
] as const;

test.beforeEach(async ({ page }) => {
  await page.route("**/api/me", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(shellUser) }),
  );
});

/** H55: the content column scrolls to the section; the page around it stays, cookie notice included. */
for (const [view, id] of LINKS)
  test(`a link to ${view}#${id} shows that section and leaves the page in place`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/design-system?view=${view}#${id}`);
    await expect(page.locator('aside[aria-labelledby="cookie-notice-title"]')).toBeVisible();
    await expect(page.locator(`#${id}`)).toBeInViewport();
    expect(
      await page.evaluate((target) => {
        // Again with the notice open: the first jump can come before it.
        document.getElementById(target)?.scrollIntoView();
        const root = document.documentElement;
        return { top: window.scrollY, room: root.scrollHeight - root.clientHeight };
      }, id),
    ).toEqual({ top: 0, room: 0 });
  });
