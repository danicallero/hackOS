import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { expect, shellUser, test } from "./fixtures";

// H55. On an event day signals arrive faster than a read completes.
test("a profile loads and switches tabs while realtime events never stop", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.pathname !== "/api/realtime/stream") return realFetch(input, init);
      const scopes = (url.searchParams.get("scopes") ?? "").split(",");
      let id = 0;
      let timer: ReturnType<typeof setInterval>;
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          const encoder = new TextEncoder();
          timer = setInterval(() => {
            id += 1;
            for (const topic of scopes) {
              const event = { type: "domain.changed", id: String(id), at: "", data: {}, topic };
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
            }
          }, 100);
        },
        cancel: () => clearInterval(timer),
      });
      return Promise.resolve(
        new Response(body, { headers: { "content-type": "text/event-stream" } }),
      );
    };
  });
  const person = {
    ...shellUser,
    id: 42,
    name: "Ana",
    surname: "Example",
    email: "ana@example.com",
    applicationStatus: null,
    badgeId: null,
    image: null,
    foodIntolerances: [],
    foodIntoleranceNotes: null,
    notes: null,
    createdAt: "2026-11-01T12:00:00Z",
    isTestAccount: false,
  };
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me") return route.fulfill({ json: { ...shellUser, capabilities: ["*"] } });
    await new Promise((resolve) => setTimeout(resolve, 400));
    if (path === "/api/users")
      return route.fulfill({ json: { users: [person], total: 1 } }).catch(() => {});
    if (path === "/api/users/42") return route.fulfill({ json: person }).catch(() => {});
    if (path === "/api/users/42/applications")
      return route.fulfill({ json: { responses: [] } }).catch(() => {});
    if (path === "/api/accreditation/lookup-user")
      return route
        .fulfill({
          json: {
            userId: 42,
            name: "Ana",
            surname: "Example",
            hasEventAccess: true,
            alreadyAccredited: false,
            currentBadge: null,
            intolerances: [],
          },
        })
        .catch(() => {});
    if (path === "/api/public/food-intolerances")
      return route.fulfill({ json: { intolerances: [] } }).catch(() => {});
    return route
      .fulfill({ status: 404, json: { error: { code: "not_found", message: "Not found" } } })
      .catch(() => {});
  });
  await page.goto("/users");
  await page.locator('a[href="/users/42"]').first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Ana Example" })).toBeVisible();
  const application = page.getByRole("link", { name: "Application", exact: true });
  const before = await application.boundingBox();
  await application.click();
  await expect(page.locator('[data-slot="underline-nav"] [aria-current="page"]')).toHaveText(
    "Application",
  );
  await expect(page.getByText("No applications yet")).toBeVisible();
  // The removal check fails here; a notice above the tabs would move them between press and release.
  expect((await application.boundingBox())?.y).toBe(before?.y);
  await page.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByText(webEn.removalEligibilityUnavailable)).toBeVisible();
});
