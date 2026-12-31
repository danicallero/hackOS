import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, motionEnds, shellUser, test } from "./fixtures";

// H73
const enterprise = {
  id: 7,
  name: "Acme Example Labs",
  website: null,
  logo_url: null,
  logo_negative_url: null,
  description: null,
  description_i18n: null,
  priority: 1,
  kind: "sponsor",
  position: 1,
  visibility: "visible",
  available_from: null,
  stand_scannable: false,
  representative_limit: null,
  created_at: "2026-01-01T00:00:00.000Z",
};

type State = "ready" | "error" | "loading";

async function openCompany(page: import("@playwright/test").Page, state: State) {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: {
          ...shellUser,
          isSponsorRep: true,
          soleSponsorEnterpriseId: 7,
          capabilities: [CAPABILITIES.HELPDESK_OFFER],
        },
      });
    if (path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    if (path === "/api/enterprises/7") return route.fulfill({ json: enterprise });
    if (path === "/api/enterprises/mine")
      return route.fulfill({ json: { enterprises: [enterprise] } });
    if (path === "/api/challenges/mine") {
      if (state === "error")
        return route.fulfill({ status: 503, json: { error: "unavailable", message: "down" } });
      if (state === "loading") return;
      return route.fulfill({ json: { challenges: [] } });
    }
    if (path === "/api/sponsor-merch") return route.fulfill({ json: { items: [] } });
    if (path === "/api/enterprises/7/slots")
      return route.fulfill({
        json: { representatives: [], claimsLeft: 0, references: [], slots: [] },
      });
    if (path === "/api/enterprises/7/activities")
      return route.fulfill({ json: { activities: [] } });
    if (path === "/api/enterprises/7/post-reviews")
      return route.fulfill({ json: { items: [], canDecide: true } });
    if (path === "/api/enterprises/7/judges") return route.fulfill({ json: { judges: [] } });
    if (path === "/api/me/applications") return route.fulfill({ json: { responses: [] } });
    if (path === "/api/sponsor-faq")
      return route.fulfill({
        json: {
          items: [
            { id: 1, kind: "qa", heading: { en: "When can we arrive?" }, body: { en: "At nine." } },
            { id: 2, kind: "text", heading: { en: "Your stand" }, body: { en: "Bring tape." } },
          ],
        },
      });
    if (path.startsWith("/api/sponsor-pages/")) return route.fulfill({ json: { dueDate: null } });
    return route.fulfill({ json: {} });
  });
  await page.goto("/sponsor-logistics?tab=company");
  await expect(page.getByRole("heading", { name: "Members" })).toBeVisible();
}

for (const [state, width] of [
  ["ready", 1440],
  ["error", 1440],
  ["loading", 1440],
  ["ready", 1100],
] as const) {
  test(`company headings share one rule while ${state} at ${width}px (H73)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openCompany(page, state);
    // Sections rise as they arrive (docs/design/ui-standard.md §5); measure the settled layout.
    await motionEnds(page);
    const rules = await page.evaluate(() =>
      ["Properties", "To do"].map((title) => {
        const heading = [...document.querySelectorAll("main section h2")].find(
          (h) => h.textContent === title,
        );
        const rule = heading?.closest(".border-b")?.getBoundingClientRect();
        return rule && { top: rule.top, bottom: rule.bottom };
      }),
    );
    expect(rules[0]).toBeTruthy();
    // Stacked on the narrow layout, so only side by side columns share a rule.
    if (width >= 1024) expect(rules[1]).toEqual(rules[0]);
    const gaps = await page.evaluate(() =>
      [...document.querySelectorAll("main [data-page-section] + [data-page-section]")].map(
        (section) =>
          Math.round(
            section.getBoundingClientRect().top -
              (section.previousElementSibling as HTMLElement).getBoundingClientRect().bottom,
          ),
      ),
    );
    expect(new Set(gaps)).toEqual(new Set([24]));
  });
}
