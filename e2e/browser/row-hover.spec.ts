import type { Locator, Page } from "@playwright/test";
import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";
import { shirtSizeResults, stubStatistics } from "./statistics-stub";

// H72: the hover fills the row, from one end of its hairline to the other.
test.skip(({ isMobile }) => Boolean(isMobile), "a finger does not hover");

type Point = { x: number; y: number };

/** The boxes under the pointer painted with the row wash, and the box that ends in a hairline around the control. */
const measure = (target: Locator) =>
  target.evaluate((control) => {
    const probe = document.createElement("i");
    probe.style.backgroundColor = "var(--row-hover)";
    document.body.append(probe);
    const wash = getComputedStyle(probe).backgroundColor;
    probe.remove();
    const ruled = (element: Element) => {
      const style = getComputedStyle(element);
      const drawn = (side: string) =>
        style.getPropertyValue(`border-${side}-style`) !== "none" &&
        Number.parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0;
      return (drawn("top") || drawn("bottom")) && !drawn("left") && !drawn("right");
    };
    let row: Element = control;
    while (row.parentElement && ![...row.parentElement.children].some(ruled))
      row = row.parentElement;
    const box = (element: Element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { left, right, top, bottom };
    };
    return {
      row: box(row),
      painted: [...document.querySelectorAll("body *")]
        .filter(
          (element) =>
            element.matches(":hover") && getComputedStyle(element).backgroundColor === wash,
        )
        .map((element) => ({
          ...box(element),
          radius: getComputedStyle(element).borderTopLeftRadius,
        })),
    };
  });

async function expectFullWash(page: Page, target: Locator, controls: Locator[] = []) {
  await target.scrollIntoViewIfNeeded();
  await expect(target).toBeVisible();
  const { row } = await measure(target);
  const own = await target.boundingBox();
  if (!own) throw new Error("The row has no box");
  const y = own.y + own.height / 2;
  const points: Point[] = [
    { x: row.left + 1, y },
    { x: (row.left + row.right) / 2, y },
    { x: row.right - 1, y },
  ];
  for (const control of controls) {
    const box = await control.boundingBox();
    if (!box) throw new Error("The control has no box");
    points.push({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  for (const point of points) {
    await page.mouse.move(point.x, point.y);
    await expect(async () => {
      const { painted } = await measure(target);
      const at = `at ${Math.round(point.x - row.left)} of ${Math.round(row.right - row.left)} px`;
      expect(painted.length, `one painted box ${at}`).toBe(1);
      const [wash] = painted;
      expect(Math.abs(wash.left - row.left), `left end ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(wash.right - row.right), `right end ${at}`).toBeLessThanOrEqual(0.5);
      expect(wash.radius, `square corners ${at}`).toBe("0px");
    }).toPass({ timeout: 3000 });
  }
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
    localStorage.setItem("hackos-language", "en");
  });
});

const ROLE = {
  id: 1,
  name: "Coordinator",
  position: 10,
  isVisible: true,
  isProtected: false,
  isSeeded: false,
  eventAccess: true,
  deletedAt: null,
  memberIds: [],
  capabilities: [{ capability: CAPABILITIES.PERMISSIONS_MANAGE, state: "allow" }],
};
const RULE = {
  id: 1,
  roleId: 1,
  roleName: "Coordinator",
  triggerEvent: "sponsor.enterprise_linked",
  sourceRoleId: null,
  sourceRoleName: null,
  action: "grant",
  enabled: true,
  enterpriseId: null,
  enterpriseName: null,
};
const QUEUE = {
  id: 1,
  enterpriseId: 1,
  enterpriseName: "Northwind",
  enterpriseLogoUrl: null,
  enterpriseLogoNegativeUrl: null,
  displayName: "Open data",
  maxInWaitingArea: 2,
  presentationSeconds: 480,
  preparationSeconds: 120,
  challenges: [{ id: 1, title: "Open data", presentationSeconds: 480, preparationSeconds: 120 }],
  rooms: [],
  criteria: null,
  teams: 3,
  evaluatedTeams: 0,
  totalTeams: 3,
  shared: false,
  evaluationStarted: false,
};
const EVENT_DATES = {
  name: "HackUDC",
  timezone: "Europe/Madrid",
  showStartCountdown: false,
  eventReminder: null,
  eventStartsAt: "2027-02-26T16:00:00.000Z",
  eventEndsAt: "2027-02-28T17:00:00.000Z",
  presenceAutoEntryAt: null,
  hackingStartsAt: "2027-02-26T20:00:00.000Z",
  hackingEndsAt: "2027-02-28T08:00:00.000Z",
  projectDraftsOpenAt: null,
  projectSubmissionsCloseAt: null,
  helpersStartAt: null,
  helpersEndAt: null,
  projectGalleryOpensAt: null,
  judgingStartsAt: null,
  judgingEndsAt: null,
  applications: [],
};
const timing = { value: 60, default: 60 };
const LIVE_ACTIVITIES = {
  maxConcurrent: 2,
  leadMinutes: 15,
  defaultLeadMinutes: 15,
  timings: {
    deadlineLead: timing,
    deadlineClosing: timing,
    accreditationLead: timing,
    accreditationTail: timing,
  },
  roles: [{ id: 1, name: "Staff" }],
  kinds: ["activity", "attendee_activity", "queue", "accreditation", "deadline"].map(
    (kind, priority) => ({ kind, priority, enabled: true, roleIds: [1], requiredCapability: null }),
  ),
};
const twice = <T extends { id: number }>(first: T, change: Partial<T>) => [
  first,
  { ...first, id: 2, ...change },
];

async function stub(page: Page, capabilities: string[], bodies: Record<string, unknown>) {
  await page.route("**/api/**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/me/public-profile") return route.fallback();
    if (pathname === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities } satisfies object });
    if (pathname.endsWith("/stream"))
      return route.fulfill({ contentType: "text/event-stream", body: ": ready\n\n" });
    return route.fulfill({ json: bodies[pathname] ?? {} });
  });
}

const PERMISSIONS = {
  "/api/roles": twice(ROLE, { name: "Mentor", position: 5 }),
  "/api/role-templates": [],
  "/api/role-grant-rules": twice(RULE, { action: "revoke" }),
  "/api/users": { users: [], total: 0 },
  "/api/enterprises": { enterprises: [] },
};

for (const width of [390, 1280])
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test("role editor: the fold's line, its help button included", async ({ page }) => {
      await stub(page, [CAPABILITIES.PERMISSIONS_MANAGE], PERMISSIONS);
      await page.goto("/permissions/1?tab=capabilities");
      const fold = page.locator("[data-slot=collapsible-trigger]").first();
      const help = page.getByRole("button", { name: /^Help with/ }).first();
      await expectFullWash(page, fold, [help]);
      await help.click();
      await expect(page.locator("[data-slot=popover-content]")).toBeVisible();
      await expect(fold).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await fold.click();
      await expect(fold).toHaveAttribute("aria-expanded", "false");
      await expectFullWash(page, fold, [help]);
    });

    test("roles and their automatic grants", async ({ page }) => {
      await stub(page, [CAPABILITIES.PERMISSIONS_MANAGE], PERMISSIONS);
      await page.goto("/permissions");
      await expectFullWash(page, page.getByRole("link", { name: /^Coordinator/ }), [
        page.getByRole("button", { name: /Coordinator/ }).first(),
      ]);
      await page.goto("/permissions?tab=rules");
      await expectFullWash(page, page.locator("main li a").first());
      await page.goto("/permissions/1?tab=grantRules");
      const rule = page.locator("main li").first();
      await expectFullWash(page, rule.getByRole("button").first(), [
        rule.getByRole("switch"),
        rule.getByRole("button").last(),
      ]);
    });

    test("panel visibility", async ({ page }) => {
      await stubStatistics(page, {
        panelKeys: ["shirt-sizes"],
        results: shirtSizeResults,
        respond: (path) =>
          path === "/api/statistics/access"
            ? {
                access: [
                  {
                    scope_key: "application:1",
                    panel_key: "shirt-sizes",
                    role_id: 2,
                    role_name: "Mentor",
                    position: 5,
                    state: "allow",
                  },
                ],
                roles: [
                  { id: 1, name: "Coordinator", position: 10, general_state: "allow" },
                  { id: 2, name: "Mentor", position: 5, general_state: "deny" },
                ],
                scopes: [{ key: "application:1", panelKeys: ["shirt-sizes"] }],
                panel_labels: {},
              }
            : undefined,
      });
      await page.route("**/api/me", (route) =>
        route.fulfill({
          json: {
            ...shellUser,
            capabilities: [CAPABILITIES.LOGISTICS_STATS, CAPABILITIES.STATISTICS_MANAGE],
          },
        }),
      );
      await page.goto("/logistics/stats?tab=before");
      await page.getByRole("button", { name: "More actions" }).first().click();
      await page.getByRole("menuitem").last().click();
      const panel = page.getByRole("dialog");
      await expectFullWash(page, panel.getByRole("button", { name: /^Mentor/ }), [
        panel.getByRole("button", { name: /Remove.*Mentor/i }),
      ]);
    });

    test("judging queues", async ({ page }) => {
      await stub(page, [CAPABILITIES.QUEUE_OPERATE, CAPABILITIES.QUEUE_MANAGE], {
        "/api/queue/groups": { groups: twice(QUEUE, { displayName: "Accessibility" }) },
      });
      await page.goto("/queue?tab=queues");
      const row = page
        .locator("main tbody tr, main .list-row")
        .filter({ hasText: "Open data", visible: true });
      await expectFullWash(page, row.getByRole("link"), [row.getByRole("button")]);
      // A table row shows the focus on its link instead.
      if (width !== 390) return;
      await page.keyboard.press("Tab");
      await row.getByRole("link").focus();
      const { row: line } = await measure(row.getByRole("link"));
      const ring = await row.getByRole("link").evaluate((link) => {
        const { width, outlineStyle } = getComputedStyle(link, "::after");
        return { width: Number.parseFloat(width), outlineStyle };
      });
      expect(ring.outlineStyle).toBe("solid");
      expect(Math.abs(ring.width - (line.right - line.left))).toBeLessThanOrEqual(0.5);
    });

    test("inbox and own applications", async ({ page }) => {
      const message = {
        id: 1,
        category: "announcement",
        payload: { subject: "Doors open", body: "Bring your ID." },
        status: "sent",
        sent_at: "2026-10-01T10:00:00.000Z",
        read_at: null,
        created_at: "2026-10-01T10:00:00.000Z",
      };
      const draft = {
        id: 1,
        application_id: 1,
        application_name: "Participants",
        status: "draft",
        submitted_at: null,
        can_delete_draft: true,
      };
      await stub(page, [], {
        "/api/me/notifications": { items: twice(message, {}), total: 2 },
        "/api/me/applications": {
          responses: twice(draft, { application_id: 2, application_name: "Mentors" }),
        },
        "/api/public/applications": { applications: [] },
      });
      await page.goto("/inbox");
      await expectFullWash(page, page.locator("main li button[aria-expanded]").first());
      await page.goto("/my-applications");
      const row = page.locator("main li").filter({ hasText: "Participants" });
      await expectFullWash(page, row.getByRole("link"), [row.getByRole("button")]);
    });

    test("the rows that fold in the event settings", async ({ page }) => {
      await stub(page, [CAPABILITIES.EVENT_MANAGE], {
        "/api/event/dates": EVENT_DATES,
        "/api/notifications/automation": {
          scheduleRemindersEnabled: false,
          scheduleReminderLeadMinutes: 15,
          defaultScheduleReminderLeadMinutes: 15,
        },
        "/api/live-activities/settings": LIVE_ACTIVITIES,
      });
      await page.goto("/settings/event?tab=dates");
      const date = page.locator("#date-eventStartsAt");
      await expectFullWash(page, date);
      await date.click();
      await expect(date).toHaveAttribute("aria-expanded", "true");
      await expectFullWash(page, date);
      await page.goto("/settings/event?tab=notifications");
      const kind = page
        .locator("main li")
        .filter({ has: page.locator("[aria-expanded]") })
        .first();
      await expectFullWash(page, kind.locator("[aria-expanded]"), [
        kind.getByRole("button", { name: /reorder/i }),
        kind.getByRole("checkbox"),
      ]);
    });

    test("the documented rows", async ({ page }) => {
      await stub(page, [], {});
      const row = (view: string) => page.goto(`/design-system?view=${view}`);
      const example = page.locator("[data-example]").filter({ visible: true });
      await row("page-row");
      await expectFullWash(page, example.locator("[data-slot=row-list] a").first());
      await row("mobile-row");
      await expectFullWash(page, example.getByRole("link", { name: /^Grace/ }).first());
      await row("builder-row&part=usage");
      await expectFullWash(page, example.locator("[data-builder-toggle]").first(), [
        example.getByRole("button", { name: /reorder/i }).first(),
      ]);
      await row("collapsible");
      await expectFullWash(page, example.locator("[data-slot=collapsible-trigger]").first());
    });
  });
