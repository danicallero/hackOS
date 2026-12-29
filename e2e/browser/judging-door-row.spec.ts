import { now } from "./clock";
import { expect, shellUser, test } from "./fixtures";
import { setupJudging } from "./judging-helpers";

const team = (id: number, minutesAtDoor: number | null) => ({
  id,
  repo_id: 91,
  repo_name: "Marea Viva",
  challenge_id: 41,
  position: id,
  status: minutesAtDoor === null ? "waiting" : "called",
  assigned_room_id: 7,
  called_at: minutesAtDoor === null ? null : new Date(now() - minutesAtDoor * 60_000).toISOString(),
});

// H29, H36, #1884
for (const language of ["es", "gl", "en"]) {
  test(`the time since the call stays on one line, ${language}`, async ({ page }) => {
    await setupJudging(page);
    await page.route("**/api/me", (route) =>
      route.fulfill({
        json: { ...shellUser, language, capabilities: ["judge:panel", "queue:operate"] },
      }),
    );
    await page.route("**/api/queue/rooms/7/view*", (route) =>
      route.fulfill({
        json: {
          room: { id: 7, name: "Room Alpha", slug: "alpha", status: "active" },
          challenge: { id: 41, title: "Challenge", judging_panel_criteria: [] },
          state: { room_id: 7, is_paused: false, max_in_waiting_area: 3 },
          active: null,
          called: [team(1, 0), team(2, 45), team(3, 125)],
          next: [team(4, null)],
          crossRoomSkips: [{ entryId: 4, reason: "busy", blockingRoomName: "Room 2" }],
        },
      }),
    );
    await page.goto("/judging");
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    const rows = page.locator("li").filter({ hasText: "Marea Viva" });
    await expect(rows).toHaveCount(4);
    await page.evaluate(() => document.fonts.ready);

    for (const width of [320, 360, 1024, 1600]) {
      await page.setViewportSize({ width, height: 1000 });
      const measured = () =>
        rows.evaluateAll((items) =>
          items.map((item) => {
            const facts = item.querySelectorAll("p")[1];
            const text = document.createRange();
            text.selectNodeContents(facts);
            return {
              lines: new Set([...text.getClientRects()].map((rect) => Math.round(rect.top))).size,
              height: item.clientHeight,
            };
          }),
        );
      await expect
        .poll(async () => (await measured()).map((row) => row.lines), { message: `${width} px` })
        .toEqual([1, 1, 1, 1]);
      // On the narrowest phone the actions go under the name.
      if (width === 320) continue;
      const heights = (await measured()).map((row) => row.height);
      expect(Math.max(...heights) - Math.min(...heights), `${width} px`).toBeLessThanOrEqual(1);
    }
  });
}
