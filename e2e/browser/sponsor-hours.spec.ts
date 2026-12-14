import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const text = {
  description: null,
  primaryLanguage: "en",
  titleI18n: {},
  descriptionI18n: {},
};
const hour = (from: number) => ({
  startsAt: `2027-02-27T${from}:00:00.000Z`,
  endsAt: `2027-02-27T${from + 1}:00:00.000Z`,
  location: "Planta 1",
});

// H68: an hour's block shows its whole text and a day never scrolls on its own.
for (const size of [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
]) {
  test(`sponsor hours are not cut at ${size.width}px`, async ({ page }, info) => {
    await page.setViewportSize(size);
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
      if (path === "/api/schedule/sponsor-slots")
        return route.fulfill({
          json: {
            activities: [],
            references: [{ ...text, ...hour(10), id: 1, title: "Breakfast", type: "meal" }],
            slots: [
              {
                ...hour(11),
                id: 2,
                claimedBy: { id: 1, name: "Acme" },
                content: { ...text, title: "Open talk", type: "talk", activityId: null },
              },
              { ...hour(12), id: 3, claimedBy: null, content: null },
            ],
          },
        });
      if (path === "/api/events/stream")
        return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
      return route.fulfill({ json: {} });
    });
    await page.goto("/sponsor-logistics?tab=schedule");
    const track = page.locator("[data-calendar-track]");
    await expect(track.locator("[aria-label]")).toHaveCount(3);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath("sponsor-hours.png") });
    // Text is squeezed inside its own line box, so the block itself never overflows.
    expect(
      await track
        .locator("[aria-label] span")
        .evaluateAll((lines) =>
          lines
            .filter(
              (line) =>
                line.getBoundingClientRect().height + 1 < line.scrollHeight ||
                line.getBoundingClientRect().bottom >
                  (line.closest("[aria-label]") as HTMLElement).getBoundingClientRect().bottom,
            )
            .map((line) => line.textContent),
        ),
    ).toEqual([]);
    expect(
      await track.evaluate((node) => {
        const scroller = node.parentElement?.parentElement as HTMLElement;
        return scroller.scrollHeight - scroller.clientHeight;
      }),
    ).toBe(0);
  });
}
