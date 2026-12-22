import { expect, shellUser, test } from "./fixtures";

test("keeps mobile shell notifications and page heading visible together", async ({ page }) => {
  test.skip(test.info().project.name !== "mobile-chromium", "Responsive shell coverage");

  await page.route("**/api/me", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(shellUser) }),
  );
  await page.route("**/api/me/notifications**", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ items: [], total: 1 }),
    }),
  );

  await page.goto("/inbox");

  const trigger = page.getByRole("button", { name: /toggle sidebar/i });
  const heading = page.getByRole("heading", { level: 1 });
  await expect(trigger).toBeVisible();
  await expect(trigger.locator('[data-sidebar="unread-indicator"]')).toBeVisible();
  await expect(heading).toBeVisible();

  const triggerBox = await trigger.boundingBox();
  const headingBox = await heading.boundingBox();
  expect(triggerBox).not.toBeNull();
  expect(headingBox).not.toBeNull();
  expect(headingBox?.x).toBeGreaterThan((triggerBox?.x ?? 0) + (triggerBox?.width ?? 0));
  // The h1 box is trimmed to cap height (H47), so compare centres.
  const centre = (box: { y: number; height: number } | null) =>
    (box?.y ?? 0) + (box?.height ?? 0) / 2;
  expect(Math.abs(centre(headingBox) - centre(triggerBox))).toBeLessThanOrEqual(2);
});

// H55. React holds a page's effects, and so its requests, until a view transition finishes.
test("a navigation loads its data even if a view transition never finishes", async ({ page }) => {
  test.skip(test.info().project.name === "mobile-chromium", "The sidebar is closed on phones");
  await page.addInitScript(() => {
    const never = new Promise<never>(() => {});
    Object.assign(document, {
      startViewTransition: (options: (() => void) | { update: () => void }) => {
        queueMicrotask(() => (typeof options === "function" ? options : options.update)());
        return {
          ready: never,
          finished: never,
          updateCallbackDone: never,
          skipTransition() {},
        };
      },
    });
  });
  await page.route("**/api/me", (route) =>
    route.fulfill({ json: { ...shellUser, capabilities: ["*"] } }),
  );
  await page.route("**/api/me/notifications**", (route) =>
    route.fulfill({ json: { items: [], total: 0 } }),
  );
  await page.goto("/inbox");
  const directory = page.locator('a[href="/users"]').first();
  await expect(directory).toBeVisible();
  const request = page.waitForRequest((candidate) =>
    new URL(candidate.url()).pathname.endsWith("/api/users"),
  );
  await directory.click();
  await request;
});
