import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { installApplicationReviewFixture } from "./application-review-fixture";
import { expect, shellUser, test } from "./fixtures";
import { stubRolesPage } from "./roles-page";

const PERSON = {
  actor_id: 1,
  actor_kind: "user",
  actor_name: "Shell",
  actor_surname: "Operator",
  actor_email: null,
  source: "web",
  reason: null,
  ip: null,
  user_agent: null,
  created_at: "2026-11-09T12:00:00Z",
};

const setUp = async (page: import("@playwright/test").Page) => {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await installApplicationReviewFixture(page.context());
  await page.route("**/api/me", (route) =>
    route.fulfill({
      json: { ...shellUser, capabilities: [CAPABILITIES.AUDIT_READ, CAPABILITIES.USERS_READ] },
    }),
  );
};

const entry = (row: object, more: object = {}) => ({
  json: { ...row, names: {}, related: [], nearby: [], ...more },
});

// H53/H8
test("reads who was taken out of a role", async ({ page }, info) => {
  await stubRolesPage(page, ["Organizer"], { members: [22] });
  await page.route("**/api/me", (route) =>
    route.fulfill({
      json: {
        ...shellUser,
        capabilities: [CAPABILITIES.PERMISSIONS_MANAGE, CAPABILITIES.AUDIT_READ],
      },
    }),
  );
  const names = { "user:22": { name: "Person 22 Example" }, "role:1": { name: "Organizer" } };
  const log: object[] = [];
  await page.route("**/api/roles/1/users/22", (route) => {
    log.push({
      ...PERSON,
      id: 9,
      entity_type: "role",
      entity_id: "1",
      action: "remove_user",
      subject_user_id: 22,
      before: { userId: 22 },
      after: null,
      changed_fields: ["userId"],
      user_agent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15",
    });
    return route.fulfill({ json: {} });
  });
  await page.route("**/api/audit**", (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === "/api/audit/actions") return route.fulfill({ json: { items: [] } });
    if (pathname === "/api/audit/9") return route.fulfill(entry(log[0] ?? {}, { names }));
    return route.fulfill({ json: { items: log, names, total: log.length } });
  });

  await page.goto("/permissions/1?tab=members");
  await page.getByRole("button", { name: /Person 22 Example/ }).click();
  await page.getByRole("menuitem").click();
  await expect.poll(() => log.length).toBe(1);

  await page.goto("/audit");
  const sentence = "Shell Operator removed Person 22 Example from the role Organizer";
  await expect(page.locator("main")).toContainText(sentence);
  await page.goto("/audit/9");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(sentence);
  await expect(page.getByRole("link", { name: "Organizer" })).toHaveAttribute(
    "href",
    "/permissions/1",
  );
  // The sentence says it all: no table of changes, and the codes stay folded.
  await expect(page.getByText("What changed")).toHaveCount(0);
  await expect(page.getByText("role/remove_user")).toHaveCount(0);
  await page.getByRole("button", { name: "Technical details" }).click();
  await expect(page.getByText("role/remove_user")).toBeVisible();
  await expect(page.getByText("Safari, macOS")).toBeVisible();
  await page.screenshot({ path: info.outputPath("audit-role.png"), fullPage: true });
});

// H53
test("tells what else the same action did and what came before", async ({ page }) => {
  await setUp(page);
  const room = { ...PERSON, entity_type: "room", entity_id: "3", before: null, after: null };
  const names = { "room:3": { name: "Lab 3" }, "user:22": { name: "Alex Roster" } };
  await page.route("**/api/audit/1", (route) =>
    route.fulfill(
      entry(
        {
          ...room,
          id: 1,
          action: "call_next",
          entity_type: "queue_entry",
          actor_id: null,
          actor_kind: "system",
          initiated_by: 22,
          initiator_name: "Alex Roster",
          about: {},
        },
        {
          names,
          related: [{ ...room, id: 2, action: "resume" }],
          nearby: [{ ...room, id: 3, action: "pause" }],
        },
      ),
    ),
  );
  await page.goto("/audit/1");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("The system");
  await expect(page.getByRole("link", { name: "Alex Roster" })).toHaveAttribute(
    "href",
    "/users/22",
  );
  await expect(page.getByRole("heading", { name: "Also in this action" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Before and after this" })).toBeVisible();
  await expect(page.getByRole("link", { name: /paused|stopped/ })).toHaveAttribute(
    "href",
    "/audit/3",
  );
  await expect(page.getByRole("link", { name: "See everything about this" })).toHaveAttribute(
    "href",
    "/audit?entityType=queue_entry&entityId=3",
  );
});

// H53
test("joins repeated entries and fits every width", async ({ page }, info) => {
  await setUp(page);
  const added = (id: number, person: number) => ({
    ...PERSON,
    id,
    entity_type: "role",
    entity_id: "5",
    action: "assign_user",
    subject_user_id: person,
    before: null,
    after: { userId: person },
  });
  const long = "Reception ".repeat(12).trim();
  await page.route("**/api/audit**", (route) =>
    route.fulfill({
      json: new URL(route.request().url()).pathname.endsWith("/actions")
        ? { items: [{ action: "assign_user", entity_type: "role" }] }
        : {
            items: [
              added(4, 22),
              added(3, 23),
              { ...PERSON, id: 2, entity_type: "room", entity_id: "3", action: "pause" },
            ],
            names: {
              "role:5": { name: long },
              "room:3": { name: null, gone: true },
              "user:22": { name: "Alex Roster" },
              "user:23": { name: null, gone: true },
            },
            total: 3,
          },
    }),
  );
  await page.goto("/audit");
  const main = page.locator("main");
  await expect(main).toContainText("Alex Roster and someone who is no longer in hackOS");
  await expect(main).toContainText("2 times in a row");
  await expect(main).not.toContainText("#");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath("audit-list.png"), fullPage: true });
});

// H53: broadcast copy is public content, unlike private review notes.
test("shows the text of a public Wallet broadcast", async ({ page }) => {
  await setUp(page);
  await page.route("**/api/audit/5", (route) =>
    route.fulfill(
      entry({
        ...PERSON,
        id: 5,
        entity_type: "wallet_operation",
        entity_id: "df863fb9-9aa8-4f90-9bc6-6b9b7f712afd",
        action: "alert_queued",
        before: null,
        after: {
          kind: "alert",
          translations: {
            en: { title: "Opening announcement", body: "Doors open at 09:00 in the main hall." },
          },
        },
        changed_fields: ["kind", "translations"],
      }),
    ),
  );
  await page.goto("/audit/5");
  for (const value of ["Opening announcement", "Doors open at 09:00 in the main hall."])
    await expect(page.getByText(value).filter({ visible: true })).toBeVisible();
  await expect(page.getByText("private content")).toHaveCount(0);
});

// H53
test("shows both values of an identifier", async ({ page }) => {
  await setUp(page);
  await page.route("**/api/audit/7", (route) =>
    route.fulfill(
      entry({
        ...PERSON,
        id: 7,
        entity_type: "user",
        entity_id: "22",
        action: "update",
        before: { email: "old@example.test" },
        after: { email: "new@example.test" },
        changed_fields: ["email"],
      }),
    ),
  );
  await page.goto("/audit/7");
  for (const value of ["old@example.test", "new@example.test"])
    await expect(page.getByText(value, { exact: true }).filter({ visible: true })).toBeVisible();
});
