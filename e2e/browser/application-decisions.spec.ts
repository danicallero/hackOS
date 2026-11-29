import { installApplicationReviewFixture } from "./application-review-fixture";
import { expect, test } from "./fixtures";

// H14 covers sending selected pending decisions in a batch.
test("outbox sends only the selected decision types with a stubbed API", async ({ page }) => {
  await installApplicationReviewFixture(page.context(), { decide: true });
  await page.route("**/api/applications/1/send-decisions", (route) =>
    route.fulfill({ json: { sent: 1, tokens: [] } }),
  );
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.goto("/applications/1?tab=outbox");
  await page.getByRole("button", { name: "Send decisions", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Send decisions", exact: true });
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
    include_accepted: false,
    include_rejected: true,
    include_waitlisted: false,
  });
  await expect(dialog).toBeHidden();
});
