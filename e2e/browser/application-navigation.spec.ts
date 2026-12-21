import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";
import { responsesApiJson } from "./responses-stub";

// H13/H27: sorting must settle so client route transitions can commit.
test("sorted review tables can navigate and use the shared statistics query", async ({
  page,
  isMobile,
}, testInfo) => {
  const errors: string[] = [];
  const retiredRequests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (/\/applications\/\d+\/stats/.test(request.url())) retiredRequests.push(request.url());
  });
  const responses = ["Grace", "Ada"].map((name, index) => ({
    id: index + 10,
    user_id: index + 20,
    name,
    email: `${name}@example.test`,
    status: "review",
    responses: {},
    reviews: [],
    avg_score: null,
    review_count: 0,
    staff_notes: null,
    submitted_at: "2026-11-01T12:00:00Z",
    decision_sent_at: null,
    confirmation_expires_at: null,
    confirmed_at: null,
    declined_at: null,
  }));
  let queryCount = 0;
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/events/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    if (path === "/api/me")
      return route.fulfill({
        json: {
          ...shellUser,
          capabilities: [
            CAPABILITIES.APPLICATIONS_MANAGE,
            CAPABILITIES.APPLICATIONS_REVIEW,
            CAPABILITIES.LOGISTICS_STATS,
            CAPABILITIES.USERS_READ,
          ],
        },
      });
    if (path === "/api/applications/1")
      return route.fulfill({
        json: {
          id: 1,
          name: "Participant form",
          template: [],
          sections: [],
          grants_role_ids: [],
          description: null,
          open_at: null,
          close_at: null,
          capacity: 100,
          confirmation_window_hours: 48,
          ask_shirt_size: false,
          ask_food_intolerances: false,
          current_form_version: 1,
          has_confirmed_responses: false,
        },
      });
    if (path.startsWith("/api/applications/1/responses")) {
      return route.fulfill({ json: responsesApiJson(new URL(route.request().url()), responses) });
    }
    if (path === "/api/statistics/query") {
      expect(route.request().postDataJSON()).toEqual({
        scopes: ["application:1"],
        panel_keys: ["overview"],
      });
      queryCount += 1;
      return route.fulfill({
        json: {
          application: { capacity: 100 },
          counts_by_status: {
            review: 2,
            accepted_internal: 24,
            accepted: 14,
            confirmed: 42,
            rejected_internal: 3,
            waitlist_internal: 5,
          },
          internal_decisions_by_wave: [
            { wave: 1, status: "accepted_internal", count: 16 },
            { wave: 2, status: "accepted_internal", count: 8 },
            { wave: 2, status: "rejected_internal", count: 3 },
            { wave: 1, status: "waitlist_internal", count: 5 },
          ],
        },
      });
    }
    if (path === "/api/users") return route.fulfill({ json: { users: [], total: 0 } });
    return route.fulfill({ json: {} });
  });
  // Narrow lists have no column headers: the same sort is a field picker plus a
  // direction toggle (data-table.tsx), so the spec drives whichever the layout shows.
  const firstRow = isMobile
    ? page.getByRole("list").filter({ hasText: "Grace" }).locator("li").first()
    : page.locator('table:not([aria-label="Pending decisions by wave"]) tbody tr').first();
  const sortByApplicant = async (reorder: boolean) => {
    if (!isMobile)
      return page.getByRole("button", { name: "Sort by Applicant", exact: true }).click();
    if (reorder) return page.getByRole("button", { name: /^(Ascending|Descending)$/ }).click();
    await page.getByRole("combobox", { name: "Sort" }).click();
    await page.getByRole("option", { name: "Applicant", exact: true }).click();
  };
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.goto("/applications/1?tab=review");
  const notice = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  if (await notice.isVisible()) await notice.locator("button").click();
  await expect(firstRow).toContainText("Grace");
  const waveOne = page.locator('[data-segment="wave-1"]');
  const waveTwo = page.locator('[data-segment="wave-2"]');
  await expect(waveOne).toBeVisible();
  await expect(waveTwo).toBeVisible();
  expect(
    await waveOne.evaluate((segment) => getComputedStyle(segment).backgroundColor),
  ).not.toEqual(await waveTwo.evaluate((segment) => getComputedStyle(segment).backgroundColor));
  const acceptedTotal = page
    .locator("dl > div")
    .filter({ has: page.getByText("Accepted", { exact: true }) });
  const unsentLine = acceptedTotal.getByText("24 unsent", { exact: true });
  const awaitingLine = acceptedTotal.getByText("14 awaiting reply", { exact: true });
  const pendingSwatches = unsentLine.locator('[data-slot="funnel-swatches"] > span');
  await expect(pendingSwatches).toHaveCount(2);
  await expect(awaitingLine.locator('[data-slot="funnel-swatches"] > span')).toHaveCount(1);
  const unsentBox = await unsentLine.boundingBox();
  const awaitingBox = await awaitingLine.boundingBox();
  const swatchBox = await pendingSwatches.last().boundingBox();
  expect(unsentBox!.x).toBeCloseTo(awaitingBox!.x, 0);
  expect(swatchBox!.x + swatchBox!.width).toBeLessThan(unsentBox!.x);
  if (process.env.HACKOS_WAVE_SCREENSHOTS && !isMobile)
    await page.screenshot({ path: "/tmp/hackos-wave-swatch-stats.png", animations: "disabled" });
  const tooltip = page.getByRole("tooltip");
  for (const { outcome, unsent, counts, excluded } of [
    {
      outcome: "Accepted",
      unsent: 24,
      counts: ["Wave 1 16", "Wave 2 8"],
      excluded: ["Wave 1 5", "Wave 2 3"],
    },
    { outcome: "Reserve list", unsent: 5, counts: ["Wave 1 5"], excluded: ["Wave 2"] },
    { outcome: "Rejected", unsent: 3, counts: ["Wave 2 3"], excluded: ["Wave 1"] },
  ]) {
    const info = page.getByRole("button", {
      name: `${outcome} · Pending decisions by wave`,
      exact: true,
    });
    const subtotal = info.locator("..");
    await expect(subtotal).toContainText(`${unsent} unsent`);
    if (outcome !== "Accepted")
      await expect(subtotal.locator('[data-slot="funnel-swatches"]')).toHaveCount(0);
    if (isMobile) await info.tap();
    else await info.hover();
    for (const count of counts)
      await expect(tooltip).toContainText(new RegExp(count.split(" ").join("\\s*")));
    for (const value of excluded)
      await expect(tooltip).not.toContainText(new RegExp(value.split(" ").join("\\s*")));
    if (process.env.HACKOS_WAVE_SCREENSHOTS && !isMobile) {
      await page.screenshot({
        path: `/tmp/hackos-wave-stats-${outcome.toLowerCase().replaceAll(" ", "-")}.png`,
        animations: "disabled",
      });
    }
    await page.keyboard.press("Escape");
    await expect(tooltip).toBeHidden();
  }
  await sortByApplicant(false);
  await expect(firstRow).toContainText("Ada");
  await sortByApplicant(true);
  await expect(firstRow).toContainText("Grace");
  await page.getByRole("tab", { name: "Outbox", exact: true }).click();
  await expect(page).toHaveURL(/tab=outbox/);
  await page.getByRole("tab", { name: "Review", exact: true }).click();
  await expect(page).toHaveURL(/tab=review/);
  await expect(firstRow).toBeVisible();
  await sortByApplicant(false);
  await expect(firstRow).toContainText("Ada");
  await page.screenshot({ path: testInfo.outputPath("review-after-sorting.png"), fullPage: true });
  // On narrow viewports the navigation is an off-canvas sheet behind the toggle.
  if (isMobile) await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await page.getByRole("link", { name: "Directory", exact: true }).click();
  await expect(page).toHaveURL(/\/users$/);
  await expect(page.getByRole("heading", { name: "People", exact: true })).toBeVisible();
  expect(queryCount).toBeGreaterThan(0);
  expect(retiredRequests).toEqual([]);
  expect(errors).toEqual([]);
});

for (const isSponsorRep of [false, true]) {
  test(`staff profile meal-plan requests respect sponsor membership: ${isSponsorRep}`, async ({
    page,
  }) => {
    let planReads = 0;
    await page.route("**/api/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/api/me/public-profile") return route.fallback();
      if (path === "/api/events/stream")
        return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
      if (path === "/api/me")
        return route.fulfill({ json: { ...shellUser, capabilities: [CAPABILITIES.USERS_READ] } });
      if (path === "/api/users/20")
        return route.fulfill({
          json: {
            ...shellUser,
            id: 20,
            name: "Ada",
            surname: "Applicant",
            isSponsorRep,
            foodIntolerances: [],
            foodIntoleranceNotes: null,
            shirtSize: null,
            dni: null,
            badgeId: null,
            image: null,
            createdAt: "2026-11-01T12:00:00Z",
          },
        });
      if (path === "/api/users/20/meal-plan") {
        planReads += 1;
        return route.fulfill({
          json: {
            meals: [
              {
                activityId: 1,
                name: "Sponsor lunch",
                nameI18n: null,
                startsAt: "2026-11-10T12:00:00Z",
                endsAt: "2026-11-10T13:00:00Z",
                location: null,
                attending: true,
                locked: false,
              },
            ],
            cutoffHours: 24,
            confirmedAt: null,
          },
        });
      }
      if (path === "/api/public/food-intolerances")
        return route.fulfill({ json: { intolerances: [] } });
      if (path === "/api/users/20/activity") return route.fulfill({ json: { passes: [] } });
      if (path === "/api/users/20/ticket")
        return route.fulfill({ json: { ticketToken: null, badgeId: null } });
      return route.fulfill({ json: {} });
    });
    await page.goto("/users/20?tab=attendance");
    await expect(page.getByRole("heading", { name: "Ada Applicant", exact: true })).toBeVisible();
    const details = page.getByRole("region", { name: "Profile details", exact: true });
    await expect(details).toBeVisible();
    await expect(details.locator("dt")).toHaveText([
      "First name",
      "Surname(s)",
      "ID number",
      "Shirt size",
      "Language",
      "Intolerances",
      "Dietary notes",
      "Staff notes",
    ]);
    // H13/#933: dev Strict Mode can replay the fetch effect. Eligibility is
    // proved by rendered data for sponsors and no request for non-sponsors.
    if (isSponsorRep) {
      await expect(page.getByText("Sponsor lunch", { exact: false })).toBeVisible();
    } else {
      expect(planReads).toBe(0);
      await expect(page.getByText("Sponsor lunch", { exact: false })).toHaveCount(0);
    }
  });
}

test("staff profile shows event access without a confirmed-spot row", async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/events/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    if (path === "/api/me")
      return route.fulfill({
        json: {
          ...shellUser,
          capabilities: [CAPABILITIES.USERS_READ, CAPABILITIES.ACCREDIT_SCAN],
        },
      });
    if (path === "/api/users/20")
      return route.fulfill({
        json: {
          ...shellUser,
          id: 20,
          name: "Ada",
          surname: "Applicant",
          foodIntolerances: [],
          foodIntoleranceNotes: null,
          shirtSize: "M",
          dni: "123",
          badgeId: "B-1",
          notes: "VIP",
          image: null,
          createdAt: "2026-11-01T12:00:00Z",
        },
      });
    if (path === "/api/accreditation/lookup-user")
      return route.fulfill({
        json: {
          userId: 20,
          name: "Ada",
          surname: "Applicant",
          email: null,
          dni: "123",
          shirtSize: "M",
          confirmed: false,
          hasEventAccess: true,
          hasTicket: true,
          alreadyAccredited: true,
          currentBadge: "B-1",
          intolerances: [],
          foodIntoleranceNotes: null,
          notes: "VIP",
        },
      });
    if (path === "/api/public/food-intolerances")
      return route.fulfill({ json: { intolerances: [] } });
    if (path === "/api/users/20/activity") return route.fulfill({ json: { passes: [] } });
    if (path === "/api/users/20/ticket")
      return route.fulfill({ json: { ticketToken: null, badgeId: null } });
    return route.fulfill({ json: {} });
  });
  await page.goto("/users/20?tab=attendance");
  const details = page.getByRole("region", { name: "Profile details", exact: true });
  await expect(details).toBeVisible();
  await expect(details.locator("dt")).toHaveText([
    "First name",
    "Surname(s)",
    "ID number",
    "Shirt size",
    "Language",
    "Event access",
    "Badge",
    "Intolerances",
    "Dietary notes",
    "Staff notes",
  ]);
  await expect(details.getByText("Confirmed spot", { exact: true })).toHaveCount(0);
  await expect(details.getByText("Yes", { exact: true }).first()).toBeVisible();
});

// H8, #935: a slow profile read must not hold up switching between a person's views.
test("staff views stay responsive when the public profile stalls", async ({ page }, info) => {
  await page.clock.install();
  const viewRouteRequests: string[] = [];
  await page.route("**/users/20?*", (route) => {
    const headers = route.request().headers();
    if (headers.rsc === "1" && !headers["next-router-prefetch"]) {
      viewRouteRequests.push(route.request().url());
      return route.abort();
    }
    return route.continue();
  });
  let releaseProfile = () => {};
  const pendingProfile = new Promise<void>((resolve) => {
    releaseProfile = resolve;
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities: [CAPABILITIES.USERS_READ] } });
    if (path === "/api/users/20")
      return route.fulfill({
        json: {
          ...shellUser,
          id: 20,
          name: "Ada",
          surname: "Applicant",
          foodIntolerances: [],
          createdAt: "2026-11-01T12:00:00Z",
        },
      });
    if (path === "/api/public/food-intolerances")
      return route.fulfill({ json: { intolerances: [] } });
    if (path === "/api/users/20/activity") return route.fulfill({ json: { passes: [] } });
    if (path === "/api/users/20/ticket")
      return route.fulfill({ json: { ticketToken: null, badgeId: null } });
    if (path === "/api/realtime/stream") {
      await pendingProfile;
      return route.abort();
    }
    if (path === "/api/users/20/public-profile") {
      await pendingProfile;
      return route.fulfill({ status: 503, json: {} });
    }
    return route.fulfill({ json: {} });
  });
  try {
    await page.goto("/users/20?tab=attendance#profile");
    const views = page.getByRole("navigation", { name: "Profile sections" });
    const profileRequest = page.waitForRequest("**/api/users/20/public-profile");
    const profile = views.getByRole("link", { name: "Public profile" });
    await profile.click();
    await profileRequest;
    await expect(profile).toHaveAttribute("aria-current", "page");
    await expect(page).toHaveURL(/tab=public-profile#profile$/);
    await page.clock.runFor(12_100);
    await expect(page.getByText("The request timed out. Try again.")).toBeVisible();

    await page.screenshot({ path: info.outputPath("public-profile-timeout.png") });

    const retry = page.waitForRequest("**/api/users/20/public-profile");
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await retry;
    await views.getByRole("link", { name: "Attendance" }).click();
    await expect(page.getByRole("region", { name: "Profile details", exact: true })).toBeVisible();
    await expect(page).toHaveURL(/tab=attendance#profile$/);
    expect(viewRouteRequests).toEqual([]);
  } finally {
    releaseProfile();
  }
});
