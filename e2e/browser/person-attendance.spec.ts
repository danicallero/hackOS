import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const meal = (activityId: number, name: string, attending: boolean | null, locked = false) => ({
  activityId,
  name,
  nameI18n: null,
  startsAt: `2026-11-1${activityId}T12:00:00Z`,
  endsAt: `2026-11-1${activityId}T13:00:00Z`,
  location: null,
  attending,
  locked,
});

const TICKET = "hackos-ticket-4f9a1c7e5b2d4830a6c1e2f7";

async function openPerson(
  page: import("@playwright/test").Page,
  codes: { ticketToken: string | null; badgeId: string | null },
  search = "",
) {
  const sent: unknown[] = [];
  let meals = [
    meal(1, "Friday dinner", true, true),
    meal(2, "Saturday lunch", false),
    meal(3, "Sunday lunch", null),
  ];
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/events/stream" || path === "/api/realtime/stream")
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    let json: unknown = {};
    if (path === "/api/me")
      json = {
        ...shellUser,
        capabilities: [
          CAPABILITIES.USERS_READ,
          CAPABILITIES.ACCREDIT_SCAN,
          CAPABILITIES.PRESENCE_SCAN,
          CAPABILITIES.PRESENCE_MANAGE,
          CAPABILITIES.MEAL_PLANS_MANAGE,
        ],
      };
    if (path === "/api/users/20")
      json = {
        ...shellUser,
        id: 20,
        name: "Ada",
        surname: "Example",
        email: "ada@example.com",
        isSponsorRep: true,
        foodIntolerances: [],
        foodIntoleranceNotes: null,
        shirtSize: "M",
        dni: null,
        badgeId: codes.badgeId,
        notes: null,
        image: null,
        createdAt: "2026-11-01T12:00:00Z",
      };
    if (path === "/api/accreditation/lookup-user")
      json = {
        userId: 20,
        name: "Ada",
        surname: "Example",
        email: "ada@example.com",
        dni: null,
        shirtSize: "M",
        confirmed: false,
        hasEventAccess: true,
        hasTicket: true,
        alreadyAccredited: codes.badgeId !== null,
        currentBadge: codes.badgeId,
        intolerances: [],
        foodIntoleranceNotes: null,
        notes: null,
      };
    if (path === "/api/users/20/ticket") json = codes;
    if (path === "/api/users/20/meal-plan") {
      if (route.request().method() === "PUT") {
        const body = route.request().postDataJSON() as {
          meals: { activityId: number; attending: boolean }[];
        };
        sent.push(body);
        meals = meals.map((item) => ({
          ...item,
          ...body.meals.find((next) => next.activityId === item.activityId),
        }));
      }
      json = { confirmedAt: null, cutoffHours: 24, meals };
    }
    if (path === "/api/presence/timeline/20" || path === "/api/users/20/certificate-evidence")
      json = {
        person: { name: "Ada", surname: "Example" },
        certaintyWindowMinutes: 720,
        activities: [],
        signals: [],
        conflicts: [],
        windows: [],
      };
    if (path === "/api/users/20/activity") json = { passes: [] };
    if (path === "/api/users/20/certificates")
      json = {
        eligibility: {
          hours: 0,
          certifiedHours: null,
          eligible: false,
          reviewRequired: true,
          reason: "review_required",
          approval: null,
        },
        certificates: [],
        types: [],
        settings: { minHours: 42, minReviewHours: 10, awardHours: null, issuerName: "GPUL" },
      };
    if (path === "/api/public/food-intolerances") json = { intolerances: [] };
    return route.fulfill({ json });
  });
  await page.goto(`/users/20${search}`);
  await expect(
    page
      .getByRole("heading", { name: webEn.ticketAndBadgeQr })
      .or(page.getByRole("heading", { name: webEn.certificateCertifiedHours })),
  ).toBeVisible();
  return sent;
}

for (const [state, codes] of [
  ["both codes", { ticketToken: TICKET, badgeId: "B-0042" }],
  ["no badge", { ticketToken: TICKET, badgeId: null }],
  ["no codes", { ticketToken: null, badgeId: null }],
] as const) {
  test(`the ticket and the badge stay level with ${state} (H22, H23)`, async ({ page }) => {
    await openPerson(page, codes);
    const boxes = page.locator('[data-slot="person-code"] > div:first-child');
    await expect(boxes).toHaveCount(2);
    await expect(page.getByText(webEn.notAvailable, { exact: true })).toHaveCount(
      Object.values(codes).filter((code) => code === null).length,
    );
    const [ticket, badge] = await Promise.all([
      boxes.nth(0).boundingBox(),
      boxes.nth(1).boundingBox(),
    ]);
    expect(badge?.height).toBe(ticket?.height);
    if ((page.viewportSize()?.width ?? 0) >= 640) expect(badge?.y).toBe(ticket?.y);
    else expect(badge?.x).toBe(ticket?.x);
    if (!codes.badgeId) {
      const row = page.locator("dt", { hasText: /^Badge$/ }).locator("xpath=..");
      await expect(row).toContainText(webEn.notSet);
    }
  });
}

test("a meal plan states its answers and saves only the one chosen (#933)", async ({ page }) => {
  const sent = await openPerson(page, { ticketToken: TICKET, badgeId: null });
  const plan = page.getByRole("region", { name: webEn.mealPlanTitle });
  await expect(plan.getByRole("checkbox")).toHaveCount(0);
  await expect(plan.getByRole("button", { name: webEn.saveChanges })).toHaveCount(0);
  await expect(plan.getByText(webEn.mealWillAttend, { exact: true })).toBeVisible();
  await expect(plan.getByText(webEn.mealWillNotAttend, { exact: true })).toBeVisible();
  const sunday = plan.getByRole("combobox", { name: /Sunday lunch/ });
  await expect(sunday).toContainText(webEn.columnUnanswered);
  await sunday.click();
  await expect(page.getByRole("option")).toHaveText([
    webEn.mealWillAttend,
    webEn.mealWillNotAttend,
  ]);
  await page.getByRole("option", { name: webEn.mealWillAttend, exact: true }).click();
  await expect.poll(() => sent).toEqual([{ meals: [{ activityId: 3, attending: true }] }]);
  await expect(sunday).toContainText(webEn.mealWillAttend);
});

test("certificates open in their own view (#1083)", async ({ page }) => {
  await openPerson(page, { ticketToken: TICKET, badgeId: null }, "?tab=certificates");
  const views = page.getByRole("navigation", { name: webEn.profileSections });
  await expect(views.getByRole("link", { name: webEn.certificates })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("heading", { name: webEn.ticketAndBadgeQr })).toHaveCount(0);
  await views.getByRole("link", { name: webEn.attendanceTab, exact: true }).click();
  await expect(page.getByRole("heading", { name: webEn.ticketAndBadgeQr })).toBeVisible();
  await expect(page.getByRole("heading", { name: webEn.certificateCertifiedHours })).toHaveCount(0);
});
