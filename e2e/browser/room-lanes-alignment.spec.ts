import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

// H29, H41
const team = (id: number, status: "called" | "waiting", position: number) => ({
  id,
  repo_id: id,
  repo_name: `Team ${id}`,
  challenge_id: 1,
  status,
  position,
  called_at: status === "called" ? "2027-02-28T09:00:00.000Z" : null,
});
const room = (id: number, atDoor: number, paused = false) => ({
  room: { id, name: `Room ${id}`, name_i18n: null, status: paused ? "paused" : "active" },
  state: { is_paused: paused, max_in_waiting_area: 3 },
  challenge: { id, title: `Queue ${id}`, queue_group_id: id },
  active: null,
  called: Array.from({ length: atDoor }, (_, index) => team(id * 10 + index, "called", index + 1)),
  next: [team(id * 10 + 9, "waiting", atDoor + 1)],
});

for (const width of [1440, 1000]) {
  test(`the headings of rooms side by side are level at ${width}px, whoever is at the door (H29)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 1200 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() => {
      localStorage.setItem("hackos-language", "en");
      localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    });
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/me/public-profile") return route.fallback();
      if (path === "/api/me")
        return route.fulfill({
          json: { ...shellUser, language: "en", capabilities: [CAPABILITIES.QUEUE_ADMIN] },
        });
      if (path === "/api/realtime/stream")
        return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
      if (path === "/api/tv/rooms")
        return route.fulfill({
          json: [room(1, 0), room(2, 1), room(3, 3), room(4, 1), room(5, 0), room(6, 0, true)],
        });
      return route.fulfill({ json: {} });
    });
    await page.goto("/queue");
    await expect(page.locator("[data-room]")).toHaveCount(6);

    const lanes = await page.locator("[data-room]").evaluateAll((rooms) =>
      rooms.map((lane) => ({
        id: lane.getAttribute("data-room"),
        top: Math.round(lane.getBoundingClientRect().top),
        headings: [...lane.querySelectorAll("h3, h4")].map((heading) =>
          Math.round(heading.getBoundingClientRect().top),
        ),
        rules: [...lane.querySelectorAll("h4")].map((heading) =>
          Math.round((heading.parentElement as HTMLElement).getBoundingClientRect().bottom),
        ),
        door: Math.round(
          (lane.querySelector("ul, p.text-center") as HTMLElement).getBoundingClientRect().height,
        ),
      })),
    );
    const rows = Map.groupBy(lanes, (lane) => lane.top);
    expect([...rows.values()].map((row) => row.length)).toEqual(
      width === 1440 ? [3, 2, 1] : [2, 2, 1, 1],
    );
    for (const row of rows.values())
      for (const lane of row) {
        expect(lane.headings, `room ${lane.id}`).toEqual(row[0].headings);
        expect(lane.rules, `room ${lane.id}`).toEqual(row[0].rules);
      }
    const height = (id: number) => lanes.find((lane) => lane.id === String(id))?.door;
    expect(height(1), "an empty door is as tall as one team").toBe(height(2));
    const gaps = await page.locator("[data-room]").evaluateAll((rooms) =>
      rooms.map((lane) => {
        const [first, second] = [...lane.children].map((part) => part.getBoundingClientRect());
        return Math.round(second.top - first.bottom);
      }),
    );
    expect(new Set(gaps), "the gap between the sections of a lane").toEqual(new Set([16]));
  });
}
