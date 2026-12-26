import type { Page } from "@playwright/test";
import type { JudgingPlannerData, PlanChanges } from "../../packages/shared/src/judging-plan";
import { expect, shellUser, test } from "./fixtures";
import { stubRealtimeStream } from "./realtime-stub";

/** H29, H39, H46: a room is given to a queue in the plan, reviewed and applied to the event. */

const teams = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

const planner = (): JudgingPlannerData => {
  const queue = (id: number, name: string, count: number) => ({
    id,
    name,
    enterpriseId: id,
    enterpriseName: `Company ${id}`,
    mandatory: false,
    challenges: 1,
    presentationMinutes: 8,
    preparationMinutes: 2,
    observed: null,
    doorPlaces: 2,
    placed: [],
    toPlace: teams(count),
  });
  const room = (id: number, name: string, queueId: number | null) => ({
    id,
    name,
    enterpriseId: queueId,
    queueId,
    doorPlaces: null,
    busy: false,
    stopped: false,
    inside: null,
  });
  return {
    eventKey: "demo",
    pastEditions: [],
    startsAt: "2027-02-28T10:00:00.000Z",
    endsAt: "2027-02-28T13:00:00.000Z",
    now: "2027-02-20T10:00:00.000Z",
    started: false,
    handoffMinutes: 5,
    projects: 24,
    drafts: 0,
    peoplePerTeam: 3,
    defaults: { presentationMinutes: 8, preparationMinutes: 2, doorPlaces: 2 },
    queues: [queue(1, "Open data", 24), queue(2, "Hardware", 6)],
    rooms: [room(11, "Room A", 1), room(12, "Room B", 2), room(13, "Room C", null)],
    teams: teams(24).map((id) => ({ id, wish: "no_preference" })),
    sharedPeople: [],
  };
};

/** The event behind the plan: applying moves its rooms, and each request is kept. */
async function openPlan(page: Page) {
  await stubRealtimeStream(page);
  const data = planner();
  const applied: PlanChanges[] = [];
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/me/public-profile") return route.fallback();
    if (pathname === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities: ["queue:admin"] } });
    if (pathname === "/api/queue/planner") return route.fulfill({ json: data });
    if (pathname === "/api/queue/planner/apply") {
      const changes = route.request().postDataJSON() as PlanChanges;
      applied.push(changes);
      for (const { roomId, to } of changes.rooms) {
        const room = data.rooms.find((own) => own.id === roomId);
        if (room) room.queueId = to;
      }
      return route.fulfill({ json: { createdRooms: [] } });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto("/queue?tab=plan");
  await expect(page.locator("[data-plan-answer]")).toBeVisible();
  return applied;
}

test("gives a spare room to a late queue and applies it to the event", async ({ page }) => {
  const applied = await openPlan(page);
  const answer = page.locator("[data-plan-answer]");
  await expect(answer).toContainText("With 2 rooms it ends around");
  await expect(answer).toContainText("late");
  await expect(page.getByRole("button", { name: "Apply to the event" })).toHaveCount(0);

  const row = page.locator('[data-plan-queue="1"]');
  await expect(row.locator("[data-plan-late]")).toBeVisible();
  await row.getByRole("button", { name: "One more room for Open data" }).click();
  await expect(row).toContainText("Room A, Room C");
  await expect(row.locator("[data-plan-late]")).toHaveCount(0);
  await expect(answer).toContainText("before the end");

  // The plan is still there after a reload.
  await page.reload();
  await expect(row).toContainText("Room A, Room C");

  await page.getByRole("button", { name: "Apply to the event" }).click();
  const review = page.getByRole("dialog");
  await expect(review).toContainText("Room C");
  await expect(review).toContainText("Open data");
  await review.getByRole("button", { name: "Apply 1 change" }).click();
  await expect(review).toBeHidden();
  expect(applied).toEqual([
    { rooms: [{ roomId: 13, from: null, to: 1 }], newRooms: [], doorPlaces: [], times: [] },
  ]);
  await expect(row).toContainText("Room A, Room C");
  await expect(page.getByRole("button", { name: "Apply to the event" })).toHaveCount(0);
});

test("moves a room between queues with the keyboard, and never writes a trial queue", async ({
  page,
}) => {
  const applied = await openPlan(page);
  await page.getByRole("button", { name: "Compare rooms for Open data" }).focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog");
  await panel.getByRole("combobox", { name: "Bring a room" }).focus();
  await page.keyboard.press("Enter");
  const roomB = page.getByRole("option", { name: /Room B/ });
  await expect(roomB).toContainText("Hardware");
  await expect(page.getByRole("option", { name: /Room C/ })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(roomB).toBeFocused();
  await page.keyboard.press("Enter");
  // The room is in the queue and the focus is back on the menu, ready for another one.
  await expect(panel.getByRole("button", { name: /Room B/ })).toBeVisible();
  await expect(panel.getByRole("combobox", { name: "Bring a room" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(page.locator('[data-plan-queue="1"]')).toContainText("Room A, Room B");
  await expect(page.locator('[data-plan-queue="2"]')).toContainText("No room");

  await page.getByRole("button", { name: "Add a trial queue" }).click();
  await panel.getByLabel("Name").fill("Best game");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const trial = page.locator("[data-plan-queue]").filter({ hasText: "Best game" });
  await expect(trial).toContainText("Trial");

  await page.getByRole("button", { name: "Apply to the event" }).click();
  await expect(panel).toContainText("Left out: Best game");
  await panel.getByRole("button", { name: "Apply 1 change" }).click();
  await expect(panel).toBeHidden();
  expect(applied).toEqual([
    { rooms: [{ roomId: 12, from: 2, to: 1 }], newRooms: [], doorPlaces: [], times: [] },
  ]);
  await expect(trial).toBeVisible();
});
