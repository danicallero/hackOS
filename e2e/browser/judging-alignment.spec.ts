import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { now } from "./clock";
import { expect, test } from "./fixtures";
import { setupJudging } from "./judging-helpers";

// H36
for (const width of [1600, 1280, 1024]) {
  test(`the two columns of the judging desk are level at ${width} px (R017)`, async ({ page }) => {
    await setupJudging(page, {
      entry: {
        status: "presenting",
        room_entered_at: new Date(now() - 9 * 60000).toISOString(),
        presentation_started_at: new Date(now() - 200000).toISOString(),
        presentation_total_seconds: 480,
      },
      pitchDeck: false,
    });
    await page.route("**/api/queue/repos/91/challenges", async (route) => {
      const body = [
        {
          entry_id: 504,
          repo_id: 91,
          id: 44,
          title: "Sustainability",
          queue_group_id: null,
          queue_name: null,
          status: "waiting",
          position: 3,
          called_at: null,
          eta_minutes: 24,
          room_id: null,
          room_name: null,
          judging_rooms: [],
        },
        ...[
          { entry_id: 501, id: 41, title: "FOSS" },
          { entry_id: 502, id: 42, title: "Rookie" },
          { entry_id: 503, id: 43, title: "Best use of AI" },
        ].map((challenge) => ({
          ...challenge,
          repo_id: 91,
          queue_group_id: 5,
          queue_name: "Open",
          status: "presenting",
          position: null,
          called_at: null,
          eta_minutes: null,
          room_id: 7,
          room_name: "Room Alpha",
          judging_rooms: [],
        })),
      ];
      return route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });
    });
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/judging");
    await expect(
      page.getByRole("link", { name: `GitHub ${webEn.opensInNewTab}`, exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "6", exact: true }).click();
    await expect(page.getByText(webEn.evaluationComplete, { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: webEn.projectLabel, exact: true }).click();
    const edges = await page.evaluate(() => {
      const rect = (el: Element | null | undefined) => el?.getBoundingClientRect() as DOMRect;
      const bar = document.querySelector("[data-stage] > div") as HTMLElement;
      const project = document.querySelector("[data-judging-anchor='project']") as HTMLElement;
      const scoring = [...document.querySelectorAll("h3")].find(
        (title) => title.textContent === "Scoring",
      )?.parentElement;
      return {
        lefts: [
          bar,
          document.querySelector("h2"),
          document.querySelector("[role='tab']"),
          project.querySelector("dt"),
        ].map((element) => rect(element).left),
        rules: [
          document.querySelector("[role='tablist']")?.closest("nav, [role='tablist']"),
          scoring,
        ].map((element) => rect(element).bottom),
        rights: [bar, scoring].map((element) => rect(element).right),
        barBottom: rect(bar).bottom,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    // H29: challenges sharing the room's queue are named, never the shared queue that groups them.
    await expect(page.getByRole("definition").filter({ hasText: "FOSS" })).toHaveText(
      "FOSS, Rookie, Best use of AI, Sustainability",
    );
    await expect(page.getByText("Open", { exact: true })).toHaveCount(0);
    for (const level of [edges.lefts, edges.rules, edges.rights])
      expect(Math.max(...level) - Math.min(...level)).toBeLessThanOrEqual(1);
    expect(edges.barBottom).toBeLessThanOrEqual(800);
    expect(edges.overflow).toBeLessThanOrEqual(0);
  });
}
