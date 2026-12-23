import {
  JUDGING_ANCHORS,
  type JudgingAnchor,
  judgingAnchorSelector,
} from "../../apps/web/src/app/(app)/judging/judging-anchors";
import { expect, test } from "./fixtures";
import { setupJudging } from "./judging-helpers";

const label = (text: string) => ({ en: text, es: text, gl: text });
const template = [
  { key: "about", kind: "textarea", label: label("About the project"), project_description: true },
  { key: "stack", kind: "library", label: label("Technologies") },
  { key: "video", kind: "text", label: label("Demo video"), project_video: true },
  {
    key: "site",
    kind: "text",
    label: label("Website"),
    judging_link: true,
    validation: { text_condition: "url" },
  },
  { key: "learned", kind: "textarea", label: label("What did you learn?") },
  { key: "shots", kind: "images", label: label("Screenshots") },
];

for (const fields of [template, []]) {
  test(`practises an evaluation without touching the event (H29-H39), ${fields.length} form fields`, async ({
    page,
    isMobile,
  }) => {
    await setupJudging(page);
    if (isMobile) await page.setViewportSize({ width: 412, height: 915 });
    await page.route("**/api/projects/form", (route) =>
      route.fulfill({ json: { template: fields, sections: [], version: 1 } }),
    );
    const calls: string[] = [];
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith("/api/")) calls.push(`${request.method()} ${path}`);
    });
    const at = (anchor: JudgingAnchor, entryId?: number) =>
      page.locator(judgingAnchorSelector(anchor, entryId)).filter({ visible: true });

    await page.goto("/judging");
    if (isMobile) await page.getByRole("button", { name: "More actions" }).click();
    await page.getByRole(isMobile ? "menuitem" : "link", { name: "Demo mode" }).click();
    // The first visit compiles the route.
    await expect(page).toHaveURL(/\/judging\/demo\?form=room$/, { timeout: 20_000 });
    await expect(at(JUDGING_ANCHORS.demoBanner)).toBeVisible();
    await expect(at(JUDGING_ANCHORS.bringIn)).toHaveCount(2);
    calls.length = 0;

    const tour = page.locator("[data-judging-tour]");
    const followTour = fields.length > 0;
    const next = async (step: string) => {
      if (!followTour) return;
      await tour.getByRole("button", { name: "Next", exact: true }).click();
      await expect(tour).toHaveAttribute("data-judging-tour", step);
    };
    if (!followTour) await tour.getByRole("button", { name: "Skip tutorial" }).click();
    for (const step of ["waiting", "notify", "queue", "bringIn"]) await next(step);

    await at(JUDGING_ANCHORS.bringIn, 1).click();
    await next("start");
    await at(JUDGING_ANCHORS.start, 1).click();
    await next("sendBack");
    await next("viewProject");
    await at(JUDGING_ANCHORS.viewProject).click();
    await page.getByRole("menuitemcheckbox", { name: "Show project details", exact: true }).click();
    await expect(at(JUDGING_ANCHORS.project, 1)).toContainText("Orballo reads the rain gauges");
    if (fields.length > 0)
      await expect(at(JUDGING_ANCHORS.project, 1)).toContainText("What did you learn?");
    await at(JUDGING_ANCHORS.timerToggle, 1).click();
    await next("criteria");

    await expect(at(JUDGING_ANCHORS.criteria)).toContainText("Score");
    for (const score of await at(JUDGING_ANCHORS.criteria)
      .getByRole("button", { name: "8", exact: true })
      .all())
      await score.click();
    const notes = at(JUDGING_ANCHORS.notes).getByRole("textbox");
    await notes.click();
    await notes.fill("Clear pitch");
    await next("submit");
    await at(JUDGING_ANCHORS.submitReview, 1).click();
    if (followTour) {
      await expect(tour).toHaveAttribute("data-judging-tour", "next");
      await tour.getByRole("button", { name: "Done" }).click();
    }
    await expect(tour).toHaveCount(0);
    await expect(at(JUDGING_ANCHORS.project, 1)).toHaveCount(0);

    await at(JUDGING_ANCHORS.demoReset).click();
    await expect(at(JUDGING_ANCHORS.bringIn, 1)).toBeVisible();
    expect(calls.filter((call) => /queue|judging|repos/.test(call))).toEqual([]);
    expect(calls.filter((call) => !call.startsWith("GET "))).toEqual([]);

    // On a phone the confirmations cover the buttons, and a hovering pointer keeps them open.
    await page.mouse.move(0, 400);
    await expect(page.locator("[data-sileo-toast]")).toHaveCount(0, { timeout: 15_000 });
    await at(JUDGING_ANCHORS.demoExit).click();
    await expect(page).toHaveURL(/\/judging$/);
  });
}
