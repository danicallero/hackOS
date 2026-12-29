import { now } from "./clock";
import { expect, test } from "./fixtures";
import { emitRealtime, stubRealtimeStream } from "./realtime-stub";

const entry = {
  id: 501,
  challenge_id: 41,
  repo_id: 91,
  assigned_room_id: null,
  status: "waiting",
  position: 1,
  call_count: 0,
  called_at: null,
  presentation_started_at: null,
  completed_at: null,
  precalled_at: null,
  created_at: "2026-08-26T09:00:00.000Z",
  updated_at: "2026-08-26T09:00:00.000Z",
  repo_name: "Deterministic Team",
};

test("propagates an external judging transition without a page reload", async ({ page }) => {
  let status: "waiting" | "called" = "waiting";

  await stubRealtimeStream(page);

  await page.route("**/api/**", async (route) => {
    if (new URL(route.request().url()).pathname === "/api/me/public-profile") {
      return route.fallback();
    }
    const url = new URL(route.request().url());
    if (url.pathname === "/api/me") {
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          id: 1,
          email: "operator@example.com",
          emailVerified: true,
          name: "Queue",
          surname: "Operator",
          language: "en",
          capabilities: ["queue:operate"],
          role: "staff",
          isSponsorRep: false,
          hasEventAccess: true,
          hasProject: false,
          hasQueueItems: false,
          canCreateProject: false,
          profileLocked: false,
        }),
      });
    }
    if (url.pathname === "/api/queue/rooms/views") {
      const current = { ...entry, status, assigned_room_id: status === "called" ? 7 : null };
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify([
          {
            room: { id: 7, name: "Room Alpha", slug: "alpha", location: "A1", status: "active" },
            state: {
              room_id: 7,
              is_paused: false,
              max_in_waiting_area: 3,
            },
            challenge: {
              id: 41,
              title: "Critical Flow",
              enterprise_name: "Fable",
              queue_group_id: 11,
            },
            active: null,
            called: status === "called" ? [current] : [],
            next: status === "waiting" ? [current] : [],
            crossRoomSkips: [],
            has_called: true,
          },
        ]),
      });
    }
    return route.fulfill({ contentType: "application/json", body: "[]" });
  });

  await page.goto("/queue");
  const room = page.getByRole("region", { name: "Room Alpha" });
  await expect(room).toContainText("Deterministic Team");

  // The teams of a lane are on screen, so its heading carries no count.
  const lane = (name: string) =>
    room.locator("section").filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(lane("Next in queue").last()).toContainText("Deterministic Team");
  status = "called";
  await expect
    .poll(() =>
      emitRealtime(page, {
        topic: "queue",
        type: "queue.entry.status_changed",
        id: "fixture-transition",
        at: new Date(now()).toISOString(),
        data: { entryId: 501 },
      }),
    )
    .toBeGreaterThan(0);

  await expect(lane("At the door").last()).toContainText("Deterministic Team");
  await expect(lane("Next in queue").last()).not.toContainText("Deterministic Team");
  await expect(room.getByRole("button", { name: "More actions" })).toBeVisible();
  expect(await page.evaluate(() => performance.getEntriesByType("navigation").length)).toBe(1);
});
