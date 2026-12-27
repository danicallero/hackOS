import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { expect, test } from "./fixtures";
import { setupJudging } from "./judging-helpers";

// H36
for (const layout of ["on", "off"]) {
  test(`judging cards share one left edge, expanded ${layout} (R017)`, async ({ page }) => {
    await setupJudging(page, {
      entry: {
        status: "presenting",
        room_entered_at: new Date(Date.now() - 9 * 60000).toISOString(),
        presentation_started_at: new Date(Date.now() - 200000).toISOString(),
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
    await page.addInitScript(
      (value) => localStorage.setItem("hackos.judging.focus-layout", value),
      layout,
    );
    await page.goto("/judging");
    await expect(
      page.getByRole("link", { name: `GitHub ${webEn.opensInNewTab}`, exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "6", exact: true }).click();
    await expect(page.getByText(webEn.evaluationComplete, { exact: true })).toBeVisible();
    const edges = await page.evaluate(() => {
      const rect = (el: Element | null | undefined) => el?.getBoundingClientRect();
      const team = [...document.querySelectorAll("h2")].find(
        (h) => h.textContent === "Deterministic Team" && !h.closest("aside"),
      );
      const card = team?.closest("section") as HTMLElement;
      const review = document.querySelector("aside[aria-label='Scoring']") as HTMLElement;
      const text = (root: Element, value: string) =>
        [...root.querySelectorAll("*")].find(
          (el) => el.children.length === 0 && el.textContent === value,
        );
      return {
        title: rect(team)?.left,
        clock: rect(card.querySelector("[data-judging-anchor='timers']"))?.left,
        fact: rect(text(card, "Members"))?.left,
        link: rect(card.querySelector("a[href='https://github.com/team/repo']"))?.left,
        reviewFooterRight: rect(review.querySelector("footer > :last-child"))?.right,
        reviewHeaderRight: (() => {
          const header = review.querySelector("header") as HTMLElement;
          return (
            header.getBoundingClientRect().right - parseFloat(getComputedStyle(header).paddingRight)
          );
        })(),
      };
    });
    // H29: challenges sharing the room's queue are named, never the shared queue that groups them.
    await expect(page.getByRole("definition").filter({ hasText: "FOSS" })).toHaveText(
      "FOSS, Rookie, Best use of AI, Sustainability",
    );
    await expect(page.getByText("Open", { exact: true })).toHaveCount(0);
    const lefts = [edges.title, edges.clock, edges.fact] as number[];
    expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThanOrEqual(1);
    expect(
      Math.abs((edges.reviewFooterRight ?? 0) - (edges.reviewHeaderRight ?? 0)),
    ).toBeLessThanOrEqual(1);
  });
}
