import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { JudgingPlannerData, PlanChanges } from "../../packages/shared/src/judging-plan";
import { expect, shellUser, test } from "./fixtures";
import { stubRealtimeStream } from "./realtime-stub";

/** H29, H39, H46: the queues of the event, and a plan that is reviewed before it is applied. */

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

/** The same queue as the list of the event gives it. */
const group = (queue: JudgingPlannerData["queues"][number], evaluatedTeams: number) => ({
  id: queue.id,
  enterpriseId: queue.enterpriseId,
  enterpriseName: queue.enterpriseName,
  displayName: queue.name,
  challenges: [{ id: queue.id, title: queue.name }],
  rooms: [],
  teams: queue.toPlace.length,
  evaluatedTeams,
  totalTeams: queue.toPlace.length + evaluatedTeams,
  shared: false,
  evaluationStarted: evaluatedTeams > 0,
});

/** The event behind the plan: applying moves its rooms, and each request is kept. */
async function openPlan(
  page: Page,
  own: Partial<JudgingPlannerData> = {},
  { tab = "queues", evaluated = 0 } = {},
) {
  await stubRealtimeStream(page);
  const data = { ...planner(), ...own };
  const applied: PlanChanges[] = [];
  await page.route("**/api/**", async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/me/public-profile") return route.fallback();
    if (pathname === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities: ["queue:admin"] } });
    if (pathname === "/api/queue/planner") return route.fulfill({ json: data });
    if (pathname === "/api/queue/groups")
      return route.fulfill({ json: { groups: data.queues.map((own) => group(own, evaluated)) } });
    if (pathname === "/api/queue/draw")
      return route.fulfill({ json: { canRedraw: false, draw: null } });
    if (pathname === "/api/queue/settings")
      return route.fulfill({ json: { schedule_start_at: data.startsAt } });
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

  await page.goto(`/queue?tab=${tab}`);
  await expect(page.locator("[data-plan-answer]")).toBeVisible();
  return applied;
}

const trying = (page: Page) => page.getByRole("region", { name: /^Planning/ });
const startPlanning = (page: Page) =>
  page.getByRole("button", { name: "Plan", exact: true }).click();
/** The whole row: the hook is on its first cell in the table and on all of it in the phone list. */
const queueRow = (page: Page, id: number) =>
  page.locator(`tr:has([data-queue-row="${id}"]), li:has([data-queue-row="${id}"])`);

test("opens on the event without a field, and a plan is left or discarded", async ({ page }) => {
  const applied = await openPlan(page, {}, { tab: "plan" });
  const tabs = page.getByRole("navigation", { name: "Queues" });
  await expect(tabs.getByRole("link", { name: "All queues" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("link", { name: "Plan", exact: true })).toHaveCount(0);
  await expect(trying(page)).toHaveCount(0);
  const row = queueRow(page, 1);
  await expect(row.getByRole("link", { name: /^Open data/ })).toHaveAttribute(
    "href",
    "/queue/queues/1",
  );

  await expect(page.getByRole("textbox")).toHaveCount(0);

  await startPlanning(page);
  await expect(trying(page)).toBeVisible();
  const teams = page.getByLabel("Teams in Open data");
  await teams.fill("30");
  // Only the number of teams: there is nothing the event could take.
  await expect(page.getByRole("button", { name: "Apply to the event" })).toHaveCount(0);
  await teams.fill("24");
  await trying(page).getByRole("button", { name: "Leave" }).click();
  await expect(trying(page)).toHaveCount(0);
  await expect(teams).toHaveCount(0);

  await startPlanning(page);
  await row.getByRole("button", { name: "One more room for Open data" }).click();
  await trying(page).getByRole("button", { name: "Discard" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).click();
  await expect(trying(page)).toHaveCount(0);
  await expect(row).not.toContainText("Room C");
  expect(applied).toEqual([]);
});

test("puts the progress and the end first during the judging", async ({ page }) => {
  await openPlan(page, { started: true, startsAt: planner().now }, { evaluated: 3 });
  const progress = page.locator("[data-judging-progress]");
  await expect(progress).toContainText("6 of 36");
  const top = async (selector: string) => (await page.locator(selector).first().boundingBox())?.y;
  await expect(page.locator("[data-plan-answer=ready]")).toBeVisible();
  expect(await top("[data-judging-progress]")).toBeLessThan((await top("[data-plan-answer]")) ?? 0);
  expect(await top("[data-plan-answer]")).toBeLessThan((await top("[data-queue-row]")) ?? 0);
  await expect(queueRow(page, 1)).toContainText("3/27");
  await expect(page.getByLabel("Teams in Open data")).toHaveCount(0);
});

test("gives a spare room to a late queue and applies it to the event", async ({
  page,
  isMobile,
}) => {
  const applied = await openPlan(page);
  const answer = page.locator("[data-plan-answer]");
  await expect(answer).toContainText("Ends between");
  await expect(answer).toContainText("Not enough time. It would take 3 rooms");
  await expect(page.getByRole("button", { name: "Apply to the event" })).toHaveCount(0);

  // The answer starts with the end of the last queue.
  const row = queueRow(page, 1);
  await expect(answer).toHaveAttribute("data-plan-answer", "ready");
  const [end] = (await answer.innerText()).match(/\d{1,2}:\d{2}/) ?? [];
  if (!end) throw new Error("no end");
  await expect(row).toContainText(end);
  await expect(row.locator("[data-plan-late]")).toBeVisible();
  await expect(row).toContainText("1 room short");
  await startPlanning(page);
  await row.getByRole("button", { name: "One more room for Open data" }).click();
  await expect(row).toContainText(isMobile ? "2 rooms" : "Room A, Room C");
  await expect(row.locator("[data-plan-late]")).toHaveCount(0);
  await expect(answer).toContainText("In time");

  // The plan is still there after a reload.
  await page.reload();
  await expect(row).toContainText(isMobile ? "2 rooms" : "Room A, Room C");

  await page.getByRole("button", { name: "Apply to the event" }).click();
  const review = page.getByRole("dialog");
  await expect(review).toContainText("Room C");
  await expect(review).toContainText("Open data");
  await review.getByRole("button", { name: "Apply 1 change" }).click();
  await expect(review).toBeHidden();
  expect(applied).toEqual([
    { rooms: [{ roomId: 13, from: null, to: 1 }], newRooms: [], doorPlaces: [], times: [] },
  ]);
  // Nothing is left in the plan, so the event is read again, with its new room.
  await expect(trying(page)).toHaveCount(0);
  await expect(row).toContainText(isMobile ? "Rooms2" : "Room A, Room C");
});

test("moves a room between queues with the keyboard, and never writes a trial queue", async ({
  page,
  isMobile,
}) => {
  const applied = await openPlan(page);
  await startPlanning(page);
  await queueRow(page, 1)
    .getByRole("button", { name: /^Open data/ })
    .focus();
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
  await expect(queueRow(page, 1)).toContainText(isMobile ? "2 rooms" : "Room A, Room B");
  await expect(queueRow(page, 2)).toContainText("1 room short");

  await page.getByRole("button", { name: "Add a trial queue" }).click();
  await panel.getByLabel("Name").fill("Best game");
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const trial = page.getByRole(isMobile ? "listitem" : "row").filter({ hasText: "Best game" });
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
    await startPlanning(page);
    await expect(trying(page)).toBeVisible();
    await check();

    await queueRow(page, 1)
      .getByRole("button", { name: /^Open data/ })
      .click();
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
  await startPlanning(page);
  const projects = page.getByLabel("Projects", { exact: true });
  await expect(projects).toHaveValue("4");
  await page.getByRole("button", { name: "Simulate 60 projects" }).click();
  await expect(projects).toHaveValue("60");
  await expect(trying(page)).toBeVisible();
  await expect(page.getByText("In the event: 4").first()).toBeVisible();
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

  await page.getByRole("button", { name: /^Use \d+ rooms$/ }).click();
  await expect(page.locator("[data-plan-answer=ready]")).toContainText("In time");

  await page.getByRole("button", { name: /^Company 4/ }).click();
  const panel = page.getByRole("dialog", { name: "Company 4" });
  await panel.getByRole("checkbox", { name: "It usually fills up" }).check();
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  const [, ...others] = (await spread()).map(Number);
  expect(others[2]).toBe(Math.max(...others));
});
