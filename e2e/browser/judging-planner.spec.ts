import AxeBuilder from "@axe-core/playwright";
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
    past: null,
    startsAt: "2027-02-28T10:00:00.000Z",
    endsAt: "2027-02-28T13:00:00.000Z",
    now: "2027-02-20T10:00:00.000Z",
    started: false,
    handoffMinutes: 5,
    projects: 24,
    submissionsOpen: false,
    people: null,
    peoplePerTeam: 3,
    defaults: { presentationMinutes: 8, preparationMinutes: 2, doorPlaces: 2 },
    queues: [queue(1, "Open data", 24), queue(2, "Hardware", 6)],
    rooms: [room(11, "Room A", 1), room(12, "Room B", 2), room(13, "Room C", null)],
    sharedPeople: [],
  };
};

/** The event behind the plan: applying moves its rooms, and each request is kept. */
async function openPlan(page: Page, own: Partial<JudgingPlannerData> = {}) {
  await stubRealtimeStream(page);
  const data = { ...planner(), ...own };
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
  await expect(answer).toContainText("With 2 rooms it usually ends around");
  await expect(answer).toContainText("There is not enough time.");
  await expect(page.getByRole("button", { name: "Apply to the event" })).toHaveCount(0);

  const row = page.locator('[data-plan-queue="1"]');
  await expect(row.locator("[data-plan-late]")).toBeVisible();
  await row.getByRole("button", { name: "One more room for Open data" }).click();
  await expect(row).toContainText("Room A, Room C");
  await expect(row.locator("[data-plan-late]")).toHaveCount(0);
  await expect(answer).toContainText("With 3 rooms it usually ends around");
  await expect(answer).not.toContainText("enough time");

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
  await page.getByRole("button", { name: "Adjust Open data" }).focus();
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

  await page.getByRole("button", { name: "Apply to the event" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel).toContainText("Left out: Best game");
  await panel.getByRole("button", { name: "Apply 1 change" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel).toBeHidden();
  expect(applied).toEqual([
    { rooms: [{ roomId: 12, from: 2, to: 1 }], newRooms: [], doorPlaces: [], times: [] },
  ]);
  await expect(trial).toBeVisible();
});

for (const theme of ["light", "dark"] as const)
  test(`the plan, its panel and the review pass the accessibility rules in ${theme}`, async ({
    page,
  }) => {
    await page.addInitScript((value) => localStorage.setItem("theme", value), theme);
    await openPlan(page);
    await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${theme}\\b`));
    const check = async () => {
      // Colours are measured once nothing moves.
      await page.evaluate(() =>
        Promise.allSettled(document.getAnimations().map((animation) => animation.finished)),
      );
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    };
    await expect(page.locator("[data-plan-answer=ready]")).toBeVisible();
    await check();

    // The name of the queue opens the same panel as Adjust.
    await page.getByRole("button", { name: "Open data", exact: true }).click();
    const panel = page.getByRole("dialog", { name: "Open data" });
    for (const name of ["With more or fewer rooms", "Its rooms", "Teams and times"])
      await expect(panel.getByRole("heading", { name })).toBeVisible();
    await expect(panel.locator("[data-plan-door-advice]")).toContainText(
      "Better 2 teams, about 6 people.",
    );
    await check();
    await panel.getByRole("combobox", { name: "Bring a room" }).click();
    await page.getByRole("option", { name: "A new trial room" }).click();
    await expect(panel.getByRole("combobox", { name: "Bring a room" })).toBeFocused();
    await panel.getByLabel("Name of Trial room 1").fill("room a");
    await expect(panel.getByRole("alert")).toContainText("already in use");
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();

    await page.getByRole("button", { name: "Apply to the event" }).click();
    await page.getByRole("checkbox", { name: /Trial room 1/ }).check();
    await expect(page.getByLabel("Name of Trial room 1")).toBeVisible();
    await check();
  });

test("simulates how the projects still to come are spread", async ({ page }) => {
  const [general, hardware] = planner().queues;
  if (!general || !hardware) throw new Error("no queues");
  const company = (id: number) => ({ ...hardware, id, name: `Company ${id}`, toPlace: [] });
  await openPlan(page, {
    submissionsOpen: true,
    projects: 4,
    people: 180,
    queues: [
      { ...general, mandatory: true, toPlace: teams(4), doorPlaces: 1 },
      ...[2, 3, 4, 5].map(company),
    ],
  });
  const projects = page.getByLabel("Projects", { exact: true });
  await expect(projects).toHaveValue("60");
  await expect(page.getByText("In the event: 4").first()).toBeVisible();
  await expect(page.getByText("Simulated teams")).toBeVisible();
  const fields = page.getByRole("textbox", { name: /^Teams in / });
  const spread = () =>
    fields.evaluateAll((all) => all.map((own) => (own as HTMLInputElement).value));
  const first = await spread();
  expect(first[0]).toBe("60");
  await page.getByRole("button", { name: "Simulate another spread" }).click();
  await expect.poll(spread).not.toEqual(first);

  // A typed number stays, whatever is drawn next.
  await page.getByLabel("Teams in Company 3").fill("7");
  await page.getByRole("button", { name: "Simulate another spread" }).click();
  await page.reload();
  await expect(page.getByLabel("Teams in Company 3")).toHaveValue("7");

  await page.getByRole("button", { name: "Use the" }).click();
  await expect(page.locator("[data-plan-answer=ready]")).toContainText("on a bad day");
  await expect(page.locator("[data-plan-answer]")).not.toContainText("enough time");

  await page.getByRole("button", { name: "Adjust Company 4" }).click();
  const panel = page.getByRole("dialog", { name: "Company 4" });
  await panel.getByRole("checkbox", { name: "It usually fills up" }).check();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const [, ...others] = (await spread()).map(Number);
  expect(others[2]).toBe(Math.max(...others));
});
