import {
  JUDGING_ANCHORS,
  judgingAnchorSelector,
} from "../../apps/web/src/app/(app)/judging/judging-anchors";
import { expect, shellUser, test } from "./fixtures";

const label = { en: "Impact", es: "Impacto", gl: "Impacto" };

test("a sponsor tries an unsaved judging form in the demo (H44)", async ({ page, context }) => {
  const writes: string[] = [];
  await context.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await context.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (request.method() !== "GET") writes.push(`${request.method()} ${path}`);
    if (path === "/api/me/public-profile")
      return route.fulfill({
        json: { onboardingCompletedAt: "2026-10-01T00:00:00.000Z", consentedAt: null },
      });
    if (path === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities: [], isSponsorRep: true } });
    if (path === "/api/me/applications") return route.fulfill({ json: { responses: [] } });
    if (path === "/api/projects/form")
      return route.fulfill({ json: { template: [], sections: [], version: 1 } });
    if (path === "/api/challenges/1")
      return route.fulfill({
        json: {
          id: 1,
          title: "Best hack",
          description: "",
          criteria: "",
          prizes: [],
          scoring: "each_judge",
          judging_panel_criteria: [
            { key: "impact", kind: "scale", label, min: 1, max: 5, required: true },
          ],
          title_i18n: null,
          description_i18n: null,
          criteria_i18n: null,
          target_seconds_per_team: 300,
          max_in_waiting_area: 2,
          visibility: "hidden",
          available_from: null,
        },
      });
    // H46
    if (path === "/api/challenges/1/winners") return route.fulfill({ json: { winners: [] } });
    if (path === "/api/repos")
      return route.fulfill({ json: { repos: [], total: 0, counts: { draft: 0, submitted: 0 } } });
    return route.fulfill({ json: { items: [], total: 0 } });
  });

  const tryInDemo = page.getByRole("button", { name: "Try in the demo" });
  await page.goto("/challenges/1");
  await expect(
    page
      .getByRole("navigation", { name: "Challenge sections" })
      .getByRole("link", { name: "Judging" }),
  ).toBeVisible();
  await expect(tryInDemo).toHaveCount(0);
  await page.goto("/challenges/1?tab=judging");
  await expect(tryInDemo).toBeInViewport({ ratio: 1 });
  await page.getByRole("button", { name: "Add criterion" }).click();
  const added = page.getByRole("group", { name: "Criterion 2" });
  await added.getByRole("textbox", { name: /^Criterion/ }).fill("Works live");
  await page
    .getByRole("group", { name: "Works live" })
    .getByRole("combobox", { name: /Works live/ })
    .click();
  await page.getByRole("option", { name: "Yes or no" }).click();
  const [demo] = await Promise.all([context.waitForEvent("page"), tryInDemo.click()]);
  const at = (anchor: (typeof JUDGING_ANCHORS)[keyof typeof JUDGING_ANCHORS], id?: number) =>
    demo.locator(judgingAnchorSelector(anchor, id)).filter({ visible: true });
  // The first visit compiles the route.
  await demo.getByRole("button", { name: "Skip tutorial" }).click({ timeout: 30_000 });

  const evaluate = async () => {
    await at(JUDGING_ANCHORS.bringIn, 1).click();
    await at(JUDGING_ANCHORS.start, 1).click();
    await expect(demo.getByRole("combobox", { name: "Room" })).toContainText("Best hack");
    const criteria = at(JUDGING_ANCHORS.criteria);
    await expect(criteria).toContainText("Impact");
    await expect(criteria).toContainText("Works live");
    await expect(criteria).not.toContainText("Innovation");
    await expect(criteria.getByRole("button", { name: "5", exact: true })).toBeVisible();
    await expect(criteria.getByRole("button", { name: "6", exact: true })).toHaveCount(0);
  };
  await evaluate();
  await demo.reload();
  await evaluate();

  expect(writes).toEqual([]);
  // Firefox closes the tab before the click reports back.
  await Promise.all([
    demo.waitForEvent("close"),
    at(JUDGING_ANCHORS.demoExit)
      .dispatchEvent("click")
      .catch(() => undefined),
  ]);
  await expect(page.getByRole("group", { name: "Works live" })).toBeVisible();

  await page.goto("/judging/demo?form=builder");
  await expect(page.getByText("This form is no longer here")).toBeVisible();
});
