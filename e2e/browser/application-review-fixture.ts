import type { BrowserContext, Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser } from "./fixtures";
import { responsesApiJson } from "./responses-stub";

/** Shared application and response data for review (H13) and Outbox (H14) checks. */
export async function installApplicationReviewFixture(
  context: BrowserContext,
  {
    navigation = false,
    decide = false,
    stats = false,
  }: { navigation?: boolean; decide?: boolean; stats?: boolean } = {},
) {
  const application = {
    id: 1,
    name: "Participant form",
    granted_role_name: "Participant",
    template: navigation
      ? [{ key: "cv", kind: "file", label: { en: "CV", es: "CV", gl: "CV" }, required: false }]
      : [],
    sections: [],
    current_form_version: 1,
    description: null,
    open_at: null,
    close_at: null,
    capacity: null,
    confirmation_window_hours: 168,
    ask_shirt_size: false,
    ask_food_intolerances: false,
    grants_role_ids: [],
    has_confirmed_responses: false,
    created_at: "2026-01-01T00:00:00.000Z",
  };
  // A closed realtime connection causes a legitimate refresh when a tab is foregrounded.
  await context.addInitScript(() => {
    const fetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (new URL(url, location.href).pathname !== "/api/realtime/stream")
        return fetch(input, init);
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(": ready\n\n"));
        },
      });
      return new Response(stream, { headers: { "content-type": "text/event-stream" } });
    };
  });
  const state = { storedScore: 4 as number | null, saveCount: 0, responseReads: 0 };
  await context.route("**/api/**", async (route) => {
    if (new URL(route.request().url()).pathname === "/api/me/public-profile") {
      return route.fulfill({
        json: { onboardingCompletedAt: "2026-10-01T00:00:00.000Z", consentedAt: null },
      });
    }
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/me") {
      await route.fulfill({
        json: {
          ...shellUser,
          id: 7,
          capabilities: [
            CAPABILITIES.APPLICATIONS_REVIEW,
            ...(decide ? [CAPABILITIES.APPLICATIONS_DECIDE] : []),
            ...(stats ? [CAPABILITIES.LOGISTICS_STATS] : []),
          ],
        },
      });
    } else if (stats && path === "/api/statistics/query") {
      await route.fulfill({
        json: {
          application: {
            id: 1,
            name: "Participant form",
            granted_role_name: "Participant",
            capacity: 120,
          },
          draft_count: 14,
          counts_by_status: {
            review: 31,
            accepted_internal: 12,
            accepted: 40,
            confirmed: 28,
            rejected_internal: 9,
            rejected: 22,
            waitlist_internal: 4,
            declined: 3,
            expired: 2,
          },
          internal_decisions_by_wave: [
            { status: "accepted_internal", wave: 1, count: 4 },
            { status: "accepted_internal", wave: 2, count: 8 },
            { status: "rejected_internal", wave: 2, count: 9 },
            { status: "waitlist_internal", wave: 2, count: 4 },
          ],
        },
      });
    } else if (path === "/api/applications/1") {
      await route.fulfill({ json: application });
    } else if (path.startsWith("/api/applications/1/responses")) {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/responses") && !url.searchParams.has("ids")) {
        state.responseReads += 1;
      }
      await route.fulfill({
        json: responsesApiJson(
          url,
          [
            {
              id: 10,
              user_id: 22,
              name: "Avery Applicant",
              email: "avery@example.test",
              status: "review",
              responses: navigation ? { cv: "uploads/cv.pdf" } : {},
              staff_notes: null,
              submitted_at: "2026-01-01T00:00:00.000Z",
              decision_sent_at: null,
              confirmation_expires_at: null,
              confirmed_at: null,
              declined_at: null,
              avg_score: state.storedScore,
              review_count: 1,
              reviews: [
                {
                  author_id: 7,
                  author_name: "Shell Operator",
                  score: state.storedScore,
                  notes: null,
                },
              ],
            },
          ].flatMap((row) =>
            navigation
              ? [
                  row,
                  {
                    ...row,
                    id: 11,
                    name: "Blair Applicant",
                    reviews: [
                      {
                        author_id: 7,
                        author_name: "Shell Operator",
                        score: 2,
                        notes: "Second review",
                      },
                    ],
                  },
                ]
              : [row],
          ),
        ),
      });
    } else if (path.endsWith("/my-review") && request.method() === "PUT") {
      state.storedScore = request.postDataJSON().score;
      state.saveCount += 1;
      await route.fulfill({ json: { score: state.storedScore, notes: null } });
    } else if (path === "/api/public/food-intolerances") {
      await route.fulfill({ json: { intolerances: [] } });
    } else {
      await route.fulfill({ json: {} });
    }
  });
  return state;
}

/** H13: enter the shared seeded review and verify its initial composer. */
export async function openApplicationReview(page: Page, width: number) {
  await page.setViewportSize({ width, height: 1000 });
  await page.goto("/applications/1?tab=review");
  const cookies = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  if (await cookies.isVisible()) await cookies.locator("button").first().click();
  await page.getByRole("button", { name: /^Avery Applicant/ }).click();
  const dialog = page.getByRole("dialog", { name: "Avery Applicant" });
  await expect(dialog).toBeVisible();
  const clear = page.getByRole("button", { name: "Clear", exact: true }).filter({ visible: true });
  await expect(clear).toHaveCount(1);
  const composer = clear.locator("..");
  await expect(composer.getByRole("button", { name: "4", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  return { dialog, clear, composer };
}
