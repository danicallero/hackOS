import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { shellUser } from "./fixtures";

/** Opens the staff talks page over a stubbed API (H68). */
export async function openSponsorTalks(page: Page, responses: Record<string, unknown>) {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, capabilities: [CAPABILITIES.SCHEDULE_MANAGE] },
      });
    if (path === "/api/events/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    return route.fulfill({ json: responses[path] ?? {} });
  });
  await page.goto("/sponsor-logistics?tab=schedule");
}
