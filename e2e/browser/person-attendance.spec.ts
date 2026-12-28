import commonEn from "../../packages/shared/locales/en/common.json" with { type: "json" };
import webEn from "../../packages/shared/locales/en/web.json" with { type: "json" };
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const rsvp = (activityId: number, name: string, answer: string | null, locked = false) => ({
  activityId,
  name,
  description: null,
  date: `2026-11-1${activityId}T12:00:00Z`,
  closesAt: `2026-11-1${activityId}T10:00:00Z`,
  location: null,
  answer,
  locked,
  isMeal: !name.startsWith("Company"),
  passDue: locked,
});

const TICKET = "hackos-ticket-4f9a1c7e5b2d4830a6c1e2f7";

async function openPerson(
  page: import("@playwright/test").Page,
  codes: { ticketToken: string | null; badgeId: string | null; passes?: unknown[] },
  search = "",
) {
  const sent: unknown[] = [];
  let items = [
    rsvp(1, "Friday dinner", "yes", true),
    rsvp(2, "Company visit", "unsure"),
    rsvp(3, "Saturday lunch", "no"),
    rsvp(4, "Sunday lunch", null),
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
    if (path === "/api/users/20/rsvps") {
      if (route.request().method() === "PUT") {
        const body = route.request().postDataJSON() as {
          answers: { activityId: number; answer: string }[];
        };
        sent.push(body);
        items = items.map((item) => ({
          ...item,
          ...body.answers.find((next) => next.activityId === item.activityId),
        }));
      }
      json = { items };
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
    if (path === "/api/users/20/activity") json = { passes: codes.passes ?? [] };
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
    if (!ticket || !badge) throw new Error("not rendered");
    expect(badge.height).toBeCloseTo(ticket.height, 1);
    if ((page.viewportSize()?.width ?? 0) >= 640) expect(badge.y).toBeCloseTo(ticket.y, 1);
    else expect(badge.x).toBeCloseTo(ticket.x, 1);
    if (!codes.badgeId) {
      const row = page.locator("dt", { hasText: /^Badge$/ }).locator("xpath=..");
      await expect(row).toContainText(webEn.notSet);
    }
  });
}

test("RSVP states every answer and saves only the one chosen (#933)", async ({ page }) => {
  const sent = await openPerson(page, { ticketToken: TICKET, badgeId: null });
  const answers = page.getByRole("region", { name: webEn.profileRsvpTitle });
  await expect(answers.getByRole("checkbox")).toHaveCount(0);
  await expect(answers.getByRole("button", { name: commonEn.saveChanges })).toHaveCount(0);
  await expect(answers.getByText(webEn.rsvpWillAttend, { exact: true })).toBeVisible();
  await expect(answers.getByText(webEn.rsvpWillNotAttend, { exact: true })).toBeVisible();
  const sunday = answers.getByRole("combobox", { name: /Sunday lunch/ });
  await expect(sunday).toContainText(webEn.rsvpUnanswered);
  await sunday.click();
  await expect(page.getByRole("option")).toHaveText([
    webEn.rsvpWillAttend,
    webEn.rsvpWillNotAttend,
    commonEn.rsvpUnsure,
  ]);
  await page.getByRole("option", { name: webEn.rsvpWillAttend, exact: true }).click();
  await expect.poll(() => sent).toEqual([{ answers: [{ activityId: 4, answer: "yes" }] }]);
  await expect(sunday).toContainText(webEn.rsvpWillAttend);
});

test("RSVP rows say who came without changing the answer (H25, H26)", async ({ page }) => {
  const pass = (id: number, activityId: number, activityName: string, category: string) => ({
    id,
    activityId,
    activityName,
    category,
    loggedAt: `2026-11-1${activityId}T12:1${id}:00Z`,
    notes: null,
  });
  await openPerson(page, {
    ticketToken: TICKET,
    badgeId: "B-0042",
    passes: [
      pass(1, 2, "Company visit", "activity"),
      pass(2, 3, "Saturday lunch", "meal"),
      pass(3, 3, "Saturday lunch", "meal"),
    ],
  });
  const rows = page
    .getByRole("region", { name: webEn.profileRsvpTitle })
    .locator("[data-slot=row-list] > li");
  await expect(rows.locator("[data-slot=row-status]")).toHaveText([
    webEn.rsvpNoPass,
    webEn.rsvpActivityAttended,
    webEn.rsvpMealServed,
  ]);
  await expect(rows.nth(0)).toContainText(webEn.rsvpWillAttend);
  await expect(rows.nth(2).getByRole("combobox")).toContainText(webEn.rsvpWillNotAttend);
  const lefts = await rows
    .locator("[data-slot=row-status]")
    .evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(1);

  await page.setViewportSize({ width: 320, height: 900 });
  const first = rows.nth(0);
  const name = await first.getByText("Friday dinner", { exact: true }).boundingBox();
  const status = await first.locator("[data-slot=row-status]").boundingBox();
  expect(name?.height).toBeLessThan(48);
  expect(status?.y).toBeGreaterThanOrEqual((name?.y ?? 0) + (name?.height ?? 0));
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

test("the header's wash fills the window and stays under the sidebar (H55)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await openPerson(page, { ticketToken: TICKET, badgeId: "B-0042" });
  await page.evaluate(() => window.scrollTo(0, 260));
  const bar = page.locator("[data-hero-content][data-sticky-top]");
  await expect(bar).toHaveAttribute("data-stuck", "");
  const layers = await bar.evaluate((element) => {
    const wash = getComputedStyle(element, "::before");
    const sidebar = document.querySelector("[data-slot=sidebar-container]") as HTMLElement;
    const box = element.getBoundingClientRect();
    const px = Number.parseFloat;
    return {
      position: wash.position,
      fillsWidth: box.left + px(wash.left) <= 0 && box.right - px(wash.right) >= window.innerWidth,
      reachesTop: box.top + px(wash.top) <= 0,
      scrollsSideways: document.documentElement.scrollWidth > window.innerWidth,
      bar: Number(getComputedStyle(element).zIndex),
      sidebar: Number(getComputedStyle(sidebar).zIndex),
    };
  });
  expect(layers).toMatchObject({
    position: "absolute",
    fillsWidth: true,
    reachesTop: true,
    scrollsSideways: false,
  });
  expect(layers.sidebar).toBeGreaterThan(layers.bar);
});
