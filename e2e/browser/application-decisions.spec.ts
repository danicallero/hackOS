import type { Page } from "@playwright/test";
import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { installApplicationReviewFixture } from "./application-review-fixture";
import { expect, test } from "./fixtures";
import { responsesApiJson } from "./responses-stub";

// H14
test("outbox sends only the selected decision types with a stubbed API", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installApplicationReviewFixture(page.context(), { decide: true, stats: true });
  let waveSent = false;
  let activeWave = 2;
  await page.route(/\/api\/applications\/1\/responses(\/(counts|ids))?(\?.*)?$/, (route) =>
    route.fulfill({
      json: responsesApiJson(
        new URL(route.request().url()),
        [
          {
            id: 21,
            user_id: 21,
            name: "Avery Applicant",
            email: "avery@example.test",
            status: waveSent ? "rejected" : "rejected_internal",
            decision_wave: 1,
            responses: {},
            reviews: [],
            review_count: 0,
          },
          {
            id: 22,
            user_id: 22,
            name: "Blair Applicant",
            email: "blair@example.test",
            status: "accepted_internal",
            decision_wave: 2,
            responses: {},
            reviews: [],
            review_count: 0,
          },
        ],
        { activeWave: activeWave },
      ),
    }),
  );
  await page.route("**/api/applications/1/decision-waves/activate", (route) => {
    const { wave, active_wave } = route.request().postDataJSON();
    expect(active_wave).toBe(activeWave);
    activeWave = wave;
    return route.fulfill({ json: { active_decision_wave: activeWave } });
  });
  await page.route("**/api/applications/1/send-decisions", (route) => {
    waveSent = true;
    return route.fulfill({ json: { sent: 1, tokens: [] } });
  });
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.goto("/applications/1?tab=outbox");
  await expect(page.getByText("Blair Applicant", { exact: true })).toBeVisible();
  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  const title = page.locator("[data-slot=page-header] [data-slot=title-line]");
  await expect
    .poll(() =>
      title.evaluate((line) => {
        line.style.overflowWrap = "normal";
        const wholeWords = line.scrollWidth <= line.clientWidth;
        line.style.overflowWrap = "";
        return wholeWords;
      }),
    )
    .toBe(true);
  await page.setViewportSize(desktop);
  await page.getByRole("button", { name: "Decision waves" }).click();
  await page.getByRole("menuitem", { name: /^Wave 1/ }).click();
  await expect(page.getByText("Avery Applicant", { exact: true })).toBeVisible();
  await expect(page.getByText("Blair Applicant", { exact: true })).toBeHidden();
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-wave-outbox.png", animations: "disabled" });
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-activate-wave.png", animations: "disabled" });
  await page.getByRole("button", { name: "Decision waves" }).click();
  await page.getByRole("button", { name: "Use wave 1 for new decisions" }).click();
  await expect(page.getByRole("button", { name: "Decision waves" })).toContainText("Wave 1");
  await page.getByRole("button", { name: "Decision waves" }).click();
  await page.getByRole("menuitem", { name: /^Wave 2/ }).click();
  await page.getByRole("button", { name: "Decision waves" }).click();
  await page.getByRole("button", { name: "Use wave 2 for new decisions" }).click();
  await expect(page.getByRole("button", { name: "Decision waves" })).toContainText("Wave 2");
  await page.getByRole("button", { name: "Decision waves" }).click();
  await page.getByRole("menuitem", { name: /^Wave 1/ }).click();
  await page.route("**/api/applications/1/decision-waves/move", (route) =>
    route.fulfill({ json: { processed: 1 } }),
  );
  await page
    .getByRole("row", { name: /Avery Applicant/ })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "More actions", exact: true }).click();
  await page.getByRole("menuitem", { name: "Move to another wave" }).click();
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({
      path: "/tmp/hackos-wave-move.png",
      animations: "disabled",
      style: "[data-sonner-toaster] { visibility: hidden }",
    });
  const [move] = await Promise.all([
    page.waitForRequest(
      (request) => new URL(request.url()).pathname === "/api/applications/1/decision-waves/move",
    ),
    page.getByRole("menuitem", { name: /^Wave 2/ }).click(),
  ]);
  expect(move.postDataJSON()).toEqual({ response_ids: [21], from_wave: 1, to_wave: 2 });
  await page.getByRole("button", { name: /^Send wave 1 \(\d+\)$/ }).click();
  const dialog = page.getByRole("dialog", { name: "Send wave 1", exact: true });
  await expect(dialog).toBeVisible();
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-wave-send.png", animations: "disabled" });
  const send = dialog.getByRole("button", { name: "Send wave 1", exact: true });
  await dialog.getByRole("checkbox", { name: "Accepted", exact: true }).click();
  await send.click();
  await expect(dialog.getByText(webEn.sendDecisionsNoneChosen)).toBeVisible();
  await dialog.getByRole("checkbox", { name: "Rejected", exact: true }).click();
  const [request] = await Promise.all([
    page.waitForRequest(
      (request) => new URL(request.url()).pathname === "/api/applications/1/send-decisions",
    ),
    send.click(),
  ]);
  expect(request.postDataJSON()).toEqual({
    wave: 1,
    include_accepted: false,
    include_rejected: true,
    include_waitlisted: false,
  });
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Blair Applicant", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Decision waves" }).click();
  await expect(page.getByRole("menuitem", { name: /^Wave 1/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-wave-completed.png", animations: "disabled" });
  await page.getByRole("tab", { name: "Review", exact: true }).click();
  await expect(page.getByText("New decisions go to wave 2", { exact: true })).toBeVisible();
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-wave-review.png", animations: "disabled" });
});

type StubRow = [id: number, status: string, wave: number | null];

async function stubWaveResponses(page: Page, rows: StubRow[]) {
  await page.route(/\/api\/applications\/1\/responses(\/(counts|ids))?(\?.*)?$/, (route) =>
    route.fulfill({
      json: responsesApiJson(
        new URL(route.request().url()),
        rows.map(([id, status, wave]) => ({
          id,
          user_id: id,
          name: `Applicant ${id}`,
          email: `applicant${id}@example.test`,
          status,
          decision_wave: wave,
          responses: {},
          reviews: [],
          review_count: 0,
        })),
        { activeWave: 2 },
      ),
    }),
  );
  const bodies: unknown[] = [];
  await page.route("**/api/responses/batch/decide", (route) => {
    bodies.push(route.request().postDataJSON());
    return route.fulfill({ json: { processed: 1, skipped: [] } });
  });
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  return bodies;
}

// H14
test("review decisions default to the active wave and can target an earlier one", async ({
  page,
}) => {
  await installApplicationReviewFixture(page.context(), { decide: true, stats: true });
  const bodies = await stubWaveResponses(page, [
    [31, "review", null],
    [32, "accepted_internal", 1],
    [33, "accepted_internal", 2],
  ]);
  await page.goto("/applications/1?tab=review");
  await page
    .getByRole("row", { name: /Applicant 31/ })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "Decide", exact: true }).click();
  await page.getByRole("menuitem", { name: "Accept", exact: true }).click();
  await expect.poll(() => bodies.length).toBe(1);
  expect(bodies[0]).toMatchObject({ decision: "accepted", response_ids: [31] });
  expect(bodies[0]).not.toHaveProperty("wave");

  await page
    .getByRole("row", { name: /Applicant 31/ })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "Decide", exact: true }).click();
  await page.getByRole("menuitem", { name: "Accept", exact: true }).hover();
  await expect(page.getByRole("menuitem", { name: "Wave 2 (active)" })).toBeVisible();
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-decide-hover.png", animations: "disabled" });
  await page.getByRole("menuitem", { name: /^Wave 1/ }).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toMatchObject({ decision: "accepted", wave: 1, response_ids: [31] });
});

test("wave screens with statistics", async ({ page }) => {
  test.skip(!process.env.HACKOS_WAVE_SCREENSHOTS, "screenshots only");
  await page.setViewportSize({ width: 1280, height: 800 });
  await installApplicationReviewFixture(page.context(), { decide: true, stats: true });
  await stubWaveResponses(page, [
    [31, "review", null],
    [32, "accepted_internal", 1],
    [33, "accepted_internal", 2],
    [34, "rejected_internal", 2],
  ]);
  const shot = (name: string) =>
    page.screenshot({ path: `/tmp/hackos-tour-${name}.png`, animations: "disabled" });

  await page.goto("/applications/1?tab=review");
  await page
    .getByRole("row", { name: /Applicant 31/ })
    .getByRole("checkbox")
    .check();
  await shot("1-review-selected");
  await page.getByRole("button", { name: "Decide", exact: true }).click();
  await page.getByRole("menuitem", { name: "Accept", exact: true }).hover();
  await expect(page.getByRole("menuitem", { name: /^Wave 1/ })).toBeVisible();
  await shot("2-decide-hover-waves");
  await page.getByRole("menuitem", { name: "Return to draft", exact: true }).hover();
  await expect(page.getByRole("menuitem", { name: /Allow late submission/ })).toBeVisible();
  await shot("2b-decide-return-to-draft");
  await page.getByRole("menuitem", { name: "Accept", exact: true }).click();
  await expect(page.getByText("Decisions applied.").first()).toBeVisible();
  await shot("3-after-decision");

  await page.getByRole("tab", { name: "Outbox", exact: true }).click();
  await expect(page.getByRole("button", { name: "Decision waves" })).toBeVisible();
  await shot("4-outbox");
  await page.getByRole("button", { name: "Decision waves" }).click();
  await shot("5-wave-dropdown-active");
  await page.getByRole("menuitem", { name: /^Wave 1/ }).click();
  await page.getByRole("button", { name: "Decision waves" }).click();
  await shot("6-wave-dropdown-other-selected");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /^Send wave 1 \(\d+\)$/ }).hover();
  await shot("7-send-tooltip");
  await page.getByRole("button", { name: /^Send wave 1 \(\d+\)$/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await shot("8-send-modal");
  await page.getByRole("dialog").getByRole("button", { name: "Decision waves" }).click();
  await page.getByRole("menuitemradio", { name: "Wave 2" }).click();
  await expect(page.getByRole("dialog", { name: "Send wave 2" })).toBeVisible();
  await shot("9-send-modal-wave-picker");
});

// H14
test("an empty active wave can be deleted from the wave menu", async ({ page }) => {
  await installApplicationReviewFixture(page.context(), { decide: true });
  await page.route(/\/api\/applications\/1\/responses(\/(counts|ids))?(\?.*)?$/, (route) =>
    route.fulfill({
      json: responsesApiJson(
        new URL(route.request().url()),
        [
          {
            id: 41,
            user_id: 41,
            name: "Applicant 41",
            email: "applicant41@example.test",
            status: "accepted_internal",
            decision_wave: 2,
            responses: {},
            reviews: [],
            review_count: 0,
          },
        ],
        { activeWave: 3 },
      ),
    }),
  );
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.goto("/applications/1?tab=outbox");
  await page.getByRole("button", { name: "Decision waves" }).click();
  await expect(page.getByRole("button", { name: "Delete wave 2" })).toHaveCount(0);
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-delete-wave.png", animations: "disabled" });
  const [request] = await Promise.all([
    page.waitForRequest((req) => req.url().endsWith("/api/applications/1/decision-waves/delete")),
    page.getByRole("button", { name: "Delete wave 3" }).click(),
  ]);
  expect(request.postDataJSON()).toEqual({ wave: 3, active_wave: 3 });
});
