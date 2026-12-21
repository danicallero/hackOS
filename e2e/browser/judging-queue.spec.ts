import { expect, test } from "./fixtures";

const entry = {
  id: 501,
  challenge_id: 41,
  repo_id: 91,
  assigned_room_id: null,
  status: "waiting",
  position: 1,
  priority: 0,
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

  // The web client reads realtime scopes over one fetch stream, never EventSource.
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    const controllers = new Set<ReadableStreamDefaultController<Uint8Array>>();
    Object.defineProperty(window, "__emitQueueEvent", {
      configurable: true,
      value: (envelope: Record<string, unknown>) => {
        const frame = `data: ${JSON.stringify({ topic: "queue", ...envelope })}\n\n`;
        for (const controller of controllers) controller.enqueue(new TextEncoder().encode(frame));
        return controllers.size;
      },
    });
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.includes("/api/realtime/stream")) return originalFetch(input, init);
      let controller: ReadableStreamDefaultController<Uint8Array>;
      const body = new ReadableStream<Uint8Array>({
        start(value) {
          controller = value;
          controllers.add(value);
        },
        cancel() {
          controllers.delete(controller);
        },
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    };
  });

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
          isEnterpriseJudge: false,
          isSponsorRep: false,
          hasEventAccess: true,
          hasProject: false,
          hasQueueItems: false,
          canCreateProject: false,
          profileLocked: false,
        }),
      });
    }
    if (url.pathname === "/api/tv/rooms") {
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
          },
        ]),
      });
    }
    return route.fulfill({ contentType: "application/json", body: "[]" });
  });

  await page.goto("/queue");
  const room = page.getByRole("region", { name: "Room Alpha" });
  await expect(room).toContainText("Deterministic Team");

  await expect(room.getByRole("heading", { name: "Queue 1" })).toBeVisible();
  status = "called";
  await expect
    .poll(() =>
      page.evaluate(() =>
        (
          window as Window & { __emitQueueEvent?: (envelope: unknown) => number }
        ).__emitQueueEvent?.({
          type: "queue.entry.status_changed",
          id: "fixture-transition",
          at: new Date().toISOString(),
          data: { entryId: 501 },
        }),
      ),
    )
    .toBeGreaterThan(0);

  await expect(room).toContainText("Deterministic Team");
  await expect(room.getByRole("heading", { name: "At the door 1" })).toBeVisible();
  await expect(room.getByRole("heading", { name: "Queue 0" })).toBeVisible();
  await expect(room.getByRole("button", { name: "More actions" })).toBeVisible();
  expect(await page.evaluate(() => performance.getEntriesByType("navigation").length)).toBe(1);
});
