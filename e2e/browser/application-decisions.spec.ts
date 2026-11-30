import { installApplicationReviewFixture } from "./application-review-fixture";
import { expect, test } from "./fixtures";

// H14 covers sending selected pending decisions in a batch.
test("outbox sends only the selected decision types with a stubbed API", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installApplicationReviewFixture(page.context(), { decide: true });
  let waveSent = false;
  let activeWave = 2;
  await page.route("**/api/applications/1/responses", (route) =>
    route.fulfill({
      json: {
        active_decision_wave: activeWave,
        responses: [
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
      },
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
  await page.getByRole("combobox", { name: "Decision waves" }).click();
  await page.getByRole("option", { name: "Wave 1", exact: true }).click();
  await expect(page.getByText("Avery Applicant", { exact: true })).toBeVisible();
  await expect(page.getByText("Blair Applicant", { exact: true })).toBeHidden();
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-wave-outbox.png", animations: "disabled" });
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-activate-wave.png", animations: "disabled" });
  await page.getByRole("button", { name: "Make wave active" }).click();
  await expect(page.getByRole("combobox", { name: "Decision waves" })).toHaveText(
    "Wave 1 (active)",
  );
  await page.getByRole("combobox", { name: "Decision waves" }).click();
  await page.getByRole("option", { name: "Wave 2", exact: true }).click();
  await page.getByRole("button", { name: "Make wave active" }).click();
  await expect(page.getByRole("combobox", { name: "Decision waves" })).toHaveText(
    "Wave 2 (active)",
  );
  await page.getByRole("combobox", { name: "Decision waves" }).click();
  await page.getByRole("option", { name: "Wave 1", exact: true }).click();
  await page.route("**/api/applications/1/decision-waves/move", (route) =>
    route.fulfill({ json: { processed: 1 } }),
  );
  await page
    .getByRole("row", { name: /Avery Applicant/ })
    .getByRole("checkbox")
    .check();
  await page.getByRole("button", { name: "Move to another wave" }).click();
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
    page.getByRole("menuitem", { name: "Wave 2", exact: true }).click(),
  ]);
  expect(move.postDataJSON()).toEqual({ response_ids: [21], from_wave: 1, to_wave: 2 });
  await page.getByRole("button", { name: "Send wave 1", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Send wave 1", exact: true });
  await expect(dialog).toBeVisible();
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-wave-send.png", animations: "disabled" });
  const send = dialog.getByRole("button", { name: "Send now", exact: true });
  await dialog.getByRole("switch", { name: "Accepted", exact: true }).click();
  await expect(send).toBeDisabled();
  await dialog.getByRole("switch", { name: "Rejected", exact: true }).click();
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
  await page.getByRole("combobox", { name: "Decision waves" }).click();
  await expect(page.getByRole("option", { name: "Wave 1", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-wave-completed.png", animations: "disabled" });
  await page.getByRole("tab", { name: "Review", exact: true }).click();
  await expect(page.getByText("New decisions go to wave 2", { exact: true })).toBeVisible();
  if (process.env.HACKOS_WAVE_SCREENSHOTS)
    await page.screenshot({ path: "/tmp/hackos-wave-review.png", animations: "disabled" });
});
