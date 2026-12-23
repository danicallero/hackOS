import type { Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { installApplicationReviewFixture } from "./application-review-fixture";
import { expect, shellUser, test } from "./fixtures";
import { responsesApiJson } from "./responses-stub";

// H13

const shot = (page: Page, name: string) =>
  process.env.HACKOS_CONFIRM_SCREENSHOTS
    ? page.waitForTimeout(600).then(() =>
        page.screenshot({
          path: `/tmp/hackos-confirm-${name}.png`,
          style: "nextjs-portal { display: none }",
        }),
      )
    : Promise.resolve();

async function signInAsDecider(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installApplicationReviewFixture(page.context(), { decide: true });
  await page.route("**/api/me", (route) =>
    route.fulfill({
      json: {
        ...shellUser,
        id: 7,
        capabilities: [
          CAPABILITIES.APPLICATIONS_REVIEW,
          CAPABILITIES.APPLICATIONS_DECIDE,
          CAPABILITIES.APPLICATIONS_EDIT_RESPONSE,
        ],
      },
    }),
  );
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
}

test("revoking a spot is confirmed inside the review modal", async ({ page }) => {
  await signInAsDecider(page);
  await page.route(/\/api\/applications\/1\/responses(\/(counts|ids))?(\?.*)?$/, (route) =>
    route.fulfill({
      json: responsesApiJson(new URL(route.request().url()), [
        {
          id: 31,
          user_id: 31,
          name: "Casey Applicant",
          email: "casey@example.test",
          status: "accepted",
          responses: {},
          reviews: [],
          review_count: 0,
          submitted_at: "2026-01-01T00:00:00.000Z",
        },
      ]),
    }),
  );
  let revoked = false;
  await page.route("**/api/responses/31/revoke-spot", (route) => {
    revoked = true;
    return route.fulfill({ json: {} });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/applications/1?tab=sent");
  await page.getByRole("button", { name: /^Casey Applicant/ }).click();
  const dialog = page.getByRole("dialog", { name: "Casey Applicant" });
  await expect(dialog).toBeVisible();

  const answers = dialog.getByRole("heading", { name: "Answers" });
  const answersTop = (await answers.boundingBox())?.y;
  await dialog.getByRole("button", { name: "Decide" }).click();
  await page.getByRole("menuitem", { name: "Revoke spot" }).click();

  const confirmation = dialog.getByRole("region", { name: "Revoke spot" });
  await expect(confirmation).toBeVisible();
  // H13: it floats over the record instead of pushing it down.
  expect((await answers.boundingBox())?.y).toBe(answersTop);
  await expect(dialog.getByRole("button", { name: "Decide" })).toBeDisabled();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await shot(page, "review-revoke");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(confirmation.getByRole("button", { name: "Revoke spot" })).toBeInViewport();
  await shot(page, "review-revoke-narrow");

  await confirmation.getByRole("button", { name: "Revoke spot" }).click();
  await expect(confirmation).toBeHidden();
  expect(revoked).toBe(true);
  await expect(dialog).toBeVisible();
});

test("a duplicate proposal is compared in a side panel and confirmed in place", async ({
  page,
}) => {
  await signInAsDecider(page);
  await page.route("**/api/applications/1/duplicates", (route) =>
    route.fulfill({
      json: {
        responses: [
          {
            id: 41,
            user_id: 41,
            name: "Dana Example",
            email: "dana@example.test",
            status: "review",
            submitted_at: "2026-01-01T10:00:00.000Z",
            dni: null,
            responses: { motivation: "I build robots on weekends." },
          },
          {
            id: 42,
            user_id: 42,
            name: "Dana Example",
            email: "dana.alt@example.test",
            status: "review",
            submitted_at: "2026-01-02T10:00:00.000Z",
            dni: null,
            responses: { motivation: "Robots, and a lot of soldering." },
          },
        ],
        candidates: [
          {
            first_response_id: 41,
            second_response_id: 42,
            reasons: ["name"],
            name_similarity: 1,
            email_similarity: 0.92,
          },
        ],
        cases: [],
      },
    }),
  );

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/applications/1?tab=duplicates");
  await page.getByRole("row", { name: /dana\.alt@example\.test/ }).click();
  const panel = page.getByRole("dialog", { name: "Compare applications" });
  await expect(panel).toBeVisible();
  await shot(page, "duplicates-panel");

  const footer = panel.locator('[data-slot="inline-confirm"]').locator("..");
  const footerBox = await footer.boundingBox();
  await panel.getByRole("button", { name: "Propose merge" }).click();
  const confirmation = panel.getByRole("region", { name: "Send the merge proposal?" });
  await expect(confirmation).toBeVisible();
  // H13
  expect(await footer.boundingBox()).toEqual(footerBox);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(confirmation.getByRole("button", { name: "Cancel" })).toBeFocused();
  await shot(page, "duplicates-confirm");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(confirmation.getByRole("button", { name: "Propose merge" })).toBeInViewport();
  await shot(page, "duplicates-confirm-narrow");

  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(confirmation).toBeHidden();
  await expect(panel.getByRole("button", { name: "Propose merge" })).toBeVisible();
});

// H12
test("submitting an application shows the decision sender inline", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  const form = {
    id: 3,
    name: "Participant form",
    granted_role_name: "Participant",
    template: [{ key: "motivation", kind: "text", label: { en: "Motivation" }, required: false }],
    sections: [],
    description: null,
    open_at: null,
    close_at: null,
    capacity: null,
    confirmation_window_hours: 168,
    ask_shirt_size: false,
    ask_food_intolerances: false,
    waitlist_enabled: false,
    created_at: "2026-01-01T00:00:00.000Z",
  };
  const draft = {
    id: 51,
    user_id: 7,
    application_id: 3,
    status: "draft",
    responses: { motivation: "Robots" },
    decision_sent_at: null,
    confirmation_expires_at: null,
    confirmed_at: null,
    declined_at: null,
    submitted_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    can_delete_draft: true,
  };
  let current = draft;
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me") return route.fulfill({ json: { ...shellUser, id: 7 } });
    if (path === "/api/public/applications/3") return route.fulfill({ json: form });
    if (path === "/api/applications/3/response") return route.fulfill({ json: current });
    if (path === "/api/applications/3/response/submit" && method === "POST") {
      current = { ...draft, status: "review", submitted_at: "2026-01-02T00:00:00.000Z" };
      return route.fulfill({
        json: { response: current, decision_sender: "applications@example.test" },
      });
    }
    if (path === "/api/public/food-intolerances")
      return route.fulfill({ json: { intolerances: [] } });
    return route.fulfill({ json: {} });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/my-applications/3");
  await page.getByRole("button", { name: "Submit application" }).click();
  const celebration = page.getByRole("status").filter({ hasText: "Application submitted!" });
  await expect(celebration).toBeVisible();
  await expect(celebration).toHaveCount(0);

  const notice = page.getByRole("status").filter({ hasText: "applications@example.test" });
  await expect(notice).toBeVisible();
  // The stepper and status already say it was submitted.
  await expect(notice).not.toContainText("Application submitted");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await shot(page, "submission-notice");
});

for (const next of ["stay", "onboarding"] as const)
  test(`confirming a place celebrates, then leads to ${next} (H15)`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
    let status = "accepted";
    await page.route("**/api/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/me/public-profile") return route.fallback();
      if (path === "/api/me")
        return route.fulfill({
          json: { ...shellUser, id: 7, hasEventAccess: status === "confirmed" },
        });
      if (path === "/api/me/responses/51/confirm") {
        status = "confirmed";
        return route.fulfill({ json: { id: 51, status } });
      }
      if (path === "/api/me/onboarding")
        return route.fulfill({
          json: {
            eventKey: "hackudc-2027",
            revision: 1,
            steps: [
              {
                step: "networking",
                status: next === "stay" ? "completed" : "pending",
                required: false,
                deferredUntil: null,
                decided: next === "stay",
                actions: next === "stay" ? [] : ["complete", "defer", "skip"],
              },
            ],
          },
        });
      if (path === "/api/applications/3/response")
        return route.fulfill({
          json: {
            id: 51,
            user_id: 7,
            application_id: 3,
            application_name: "Participant form",
            status,
            template: [],
            sections: [],
            responses: {},
            decision_sent_at: "2026-01-03T00:00:00.000Z",
            confirmation_expires_at: "2099-01-01T00:00:00.000Z",
            confirmed_at: status === "confirmed" ? "2026-01-04T00:00:00.000Z" : null,
            declined_at: null,
            submitted_at: "2026-01-02T00:00:00.000Z",
            created_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-01T00:00:00.000Z",
            can_delete_draft: false,
          },
        });
      if (path === "/api/public/applications/3") return route.fulfill({ status: 404, json: {} });
      return route.fulfill({ json: { items: [], intolerances: [], unreadCount: 0 } });
    });
    await page.goto("/my-applications/3");
    await page
      .getByRole("button", { name: /^Confirm/ })
      .first()
      .click();
    const celebration = page.locator(".celebration");
    await expect(celebration).toContainText("Your place is confirmed");
    await expect(page).toHaveURL(/\/my-applications\/3$/);
    await expect(celebration).toHaveCount(0);
    await expect(page).toHaveURL(next === "stay" ? /\/my-applications\/3$/ : /\/onboarding\?next=/);
  });
