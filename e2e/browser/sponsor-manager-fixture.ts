import type { Page, Route } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { shellUser } from "./fixtures";

export async function stubSponsorManager(
  page: Page,
  handle: (route: Route, path: string) => Promise<void>,
) {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, capabilities: [CAPABILITIES.SPONSORS_MANAGE] },
      });
    if (path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    return handle(route, path);
  });
}
