import { EVENTS } from "../../packages/shared/src/events";
import { now } from "./clock";
import { expect, test } from "./fixtures";
import { emitRealtime, stubRealtimeStream } from "./realtime-stub";
import { shirtSizeResults, stubStatistics } from "./statistics-stub";

// H24/H27: occupancy and servings are separate populations; application charts belong to Before.
test("application charts stay in Before while During shows live meal coverage", async ({
  page,
}, testInfo) => {
  let extraServing = 0;
  await stubRealtimeStream(page);
  await stubStatistics(page, {
    panelKeys: ["shirt-sizes"],
    results: shirtSizeResults,
    respond(path) {
      if (path === "/api/logistics/stats/by-staff") return { items: [] };
      if (path === "/api/presence/hours") return [];
      if (path !== "/api/logistics/stats") return undefined;
      return {
        accreditedCount: 120,
        currentlyPresent: 100,
        accreditedByRole: [],
        attendanceByRole: [],
        projects: { total: 0, challenges: [] },
        meals: [
          {
            activityId: 1,
            name: "Lunch",
            served: 95 + extraServing,
            distinctPeople: 80 + extraServing,
            repeats: 15,
            presentAttendees: 70 + extraServing,
          },
        ],
        activities: [],
      };
    },
  });
  for (const width of [1440, 390]) {
    extraServing = 0;
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/logistics/stats?tab=during");
    const notice = page.locator('aside[aria-labelledby="cookie-notice-title"]');
    if (await notice.isVisible()) await notice.locator("button").click();
    await page.getByRole("link", { name: "Meals served", exact: true }).click();
    await expect(page).toHaveURL(/#meals$/);
    await expect(page.getByRole("heading", { name: "Meals", level: 2, exact: true })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "T-shirt size distribution", exact: true }),
    ).toHaveCount(0);
    await page.getByText("Lunch", { exact: true }).click();
    await expect(page).toHaveURL(/\/logistics\/stats\/meals\/1$/);
    await expect(page.getByRole("heading", { name: "Lunch", level: 1 })).toBeVisible();
    const detail = page.locator("main");
    await expect(
      detail.getByRole("img", { name: "People currently at the event", exact: true }),
    ).toBeVisible();
    await expect(detail.getByRole("term").filter({ hasText: /^Have eaten$/ })).toBeVisible();
    await expect(detail.locator("dd").filter({ hasText: /^70$/ })).toBeVisible();
    await expect(detail.locator("dd").filter({ hasText: /^30$/ })).toBeVisible();
    extraServing = 1;
    await expect
      .poll(() =>
        emitRealtime(page, {
          topic: "logistics",
          type: EVENTS.LOGISTICS_ACTIVITY_SCAN,
          id: "1",
          at: new Date(now()).toISOString(),
          data: {},
        }),
      )
      .toBeGreaterThan(0);
    await expect(detail.locator("dd").filter({ hasText: /^71$/ })).toBeVisible();
    await expect(detail.locator("dd").filter({ hasText: /^29$/ })).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`meal-detail-${width}.png`),
      animations: "disabled",
    });
    await page.locator("[data-back-link]").click();
    await expect(page).toHaveURL(/\/logistics\/stats\?tab=during#meals$/);
    await page.getByRole("link", { name: "After", exact: true }).click();
    await expect(page.getByRole("term").filter({ hasText: /^Attended$/ })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "T-shirt size distribution", exact: true }),
    ).toHaveCount(0);
    await page.getByRole("link", { name: "Before", exact: true }).click();
    await expect(
      page.getByRole("img", { name: "T-shirt size distribution", exact: true }),
    ).toBeVisible();
  }
});
