import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const sample = (id: number, title: string, start: string, end: string, visibility = "hidden") => ({
  id,
  title,
  description: null,
  location: "Main hall",
  type: "workshop",
  startsAt: start,
  endsAt: end,
  visibility,
  publishAt: null,
  audiences: [],
  primaryLanguage: "en",
  titleI18n: {},
  descriptionI18n: {},
});

async function setup(page: import("@playwright/test").Page, canManage: boolean) {
  const items = [
    sample(1, "Opening workshop", "2026-10-13T10:00:00.000Z", "2026-10-13T12:00:00.000Z", "shown"),
    sample(2, "Parallel session", "2026-10-13T11:00:00.000Z", "2026-10-13T13:00:00.000Z"),
  ];
  const updates: unknown[] = [];
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    let body: unknown = { items: [] };
    if (path === "/api/me")
      body = {
        ...shellUser,
        eventTimezone: "UTC",
        capabilities: [canManage ? CAPABILITIES.SCHEDULE_MANAGE : CAPABILITIES.SCHEDULE_READ],
      };
    if (path === "/api/enterprises") body = { enterprises: [] };
    if (path.endsWith("/owners")) body = { owners: [] };
    if (path.endsWith("/rsvp"))
      body = {
        enabled: false,
        kinds: [],
        roleIds: [],
        nameI18n: {},
        descriptionI18n: {},
        rsvpDate: null,
        closesAt: null,
        defaults: {
          name: "",
          description: null,
          date: "2026-10-13T00:00:00.000Z",
          closesAt: "2026-10-13T00:00:00.000Z",
        },
        counts: null,
      };
    if (path === "/api/roles") body = { roles: [] };
    if (path === "/api/schedule") {
      if (route.request().method() === "POST") {
        const input = route.request().postDataJSON();
        const created = { ...sample(3, input.title, input.startsAt, input.endsAt), ...input };
        items.push(created);
        body = created;
      } else body = { items };
    }
    if (path.startsWith("/api/schedule/") && route.request().method() === "PATCH") {
      const id = Number(path.split("/").at(-1));
      const item = items.find((entry) => entry.id === id);
      const patch = route.request().postDataJSON();
      updates.push(patch);
      if (item) Object.assign(item, patch);
      body = item;
    }
    await route.fulfill({ json: body });
  });
  await page.goto("/schedule");
  const cookies = page.locator('aside[aria-labelledby="cookie-notice-title"]');
  await expect(cookies).toBeVisible();
  await cookies.locator("button").first().click();
  await page.getByRole("radio", { name: "Calendar", exact: true }).check({ force: true });
  return { items, updates };
}

test("calendar retains view and supports drag, keyboard and undo", async ({ page }) => {
  const { updates } = await setup(page, true);
  const first = page.getByRole("button", { name: /^Opening workshop,/ });
  const second = page.getByRole("button", { name: /^Parallel session,/ });
  await expect(first).toBeVisible();
  expect((await first.boundingBox())?.x).not.toBe((await second.boundingBox())?.x);
  await page.screenshot({
    path: "artifacts/schedule-calendar.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.reload();
  await expect(first).toBeVisible();
  // H59: a published activity moves at once; the toast's Undo writes the old time back.
  await first.focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => updates.length).toBe(1);
  expect(updates[0]).toMatchObject({
    startsAt: "2026-10-13T10:30:00.000Z",
    endsAt: "2026-10-13T12:30:00.000Z",
  });
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await page.screenshot({
    path: "artifacts/schedule-calendar-undo.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => updates.length).toBe(2);
  expect(updates[1]).toMatchObject({
    startsAt: "2026-10-13T10:00:00.000Z",
    endsAt: "2026-10-13T12:00:00.000Z",
  });
  await first.focus();
  await page.keyboard.press("Shift+ArrowDown");
  await expect.poll(() => updates.length).toBe(3);
  expect(updates[2]).toMatchObject({ endsAt: "2026-10-13T12:30:00.000Z" });
  const box = await second.boundingBox();
  if (!box) throw new Error("Missing calendar item");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => updates.length).toBe(4);
  // The planner scrolls inside its own viewport; bring the moved block's bottom edge into it.
  await second.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const resized = await second.boundingBox();
  if (!resized) throw new Error("Missing moved item");
  await page.mouse.move(resized.x + resized.width / 2, resized.y + resized.height - 2);
  await page.mouse.down();
  await page.mouse.move(resized.x + resized.width / 2, resized.y + resized.height + 38, {
    steps: 4,
  });
  await page.mouse.up();
  await expect.poll(() => updates.length).toBe(5);
  // The Undo toast stays at the bottom centre until it expires (H59).
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toHaveCount(0, {
    timeout: 10_000,
  });
  await page.getByRole("radio", { name: "List", exact: true }).check({ force: true });
  await expect(page.getByRole("table")).toBeVisible();
  await page.screenshot({
    path: "artifacts/schedule-list.png",
    fullPage: true,
    animations: "disabled",
  });
});

test("dragging a free range prefills the creation form and clicking opens an activity", async ({
  page,
}) => {
  await setup(page, true);
  const track = page.locator("[data-calendar-track]").first();
  const box = await track.boundingBox();
  if (!box) throw new Error("Missing calendar track");
  // Empty hours fold away (T7): the track starts an hour before the first activity, 96px an hour.
  await page.mouse.move(box.x + box.width - 1, box.y + 0.5 * 96);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 1, box.y + 1.5 * 96, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#schedule-starts")).toHaveValue("2026-10-13");
  await expect(page.locator("#schedule-ends")).toHaveValue("2026-10-13");
  await expect(page.getByRole("dialog").locator('input[type="time"]').nth(0)).toHaveValue("09:30");
  await expect(page.getByRole("dialog").locator('input[type="time"]').nth(1)).toHaveValue("10:30");
  await page.screenshot({
    path: "artifacts/schedule-calendar-create.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.locator("#schedule-title").fill("New workshop");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: /^New workshop,/ })).toBeVisible();
  await page.getByRole("button", { name: /^Opening workshop,/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#schedule-title")).toHaveValue("Opening workshop");
  await page.getByRole("dialog").locator('input[type="time"]').first().fill("09:30");
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
});

test("an activity can be dragged onto another day", async ({ page }) => {
  const { updates } = await setup(page, true);
  await page.getByLabel("Add day").fill("2026-10-14");
  const second = page.getByRole("button", { name: /^Parallel session,/ });
  const item = await second.boundingBox();
  const next = await page.locator("[data-calendar-track]").nth(1).boundingBox();
  if (!item || !next) throw new Error("Missing calendar columns");
  await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
  await page.mouse.down();
  // Sideways only, to the next day's column: the hour is kept.
  await page.mouse.move(next.x + next.width / 2, item.y + item.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => updates.length).toBe(1);
  expect(updates[0]).toMatchObject({
    startsAt: "2026-10-14T11:00:00.000Z",
    endsAt: "2026-10-14T13:00:00.000Z",
  });
});

test("read-only calendar does not expose retiming controls", async ({ page }) => {
  const { updates } = await setup(page, false);
  await expect(
    page.getByRole("group", { name: "Calendar" }).getByText("Opening workshop", { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /^Opening workshop,/ })).toHaveCount(0);
  await expect(page.getByLabel("Add day")).toHaveCount(0);
  expect(updates).toHaveLength(0);
  await page.screenshot({
    path: "artifacts/schedule-calendar-readonly.png",
    fullPage: true,
    animations: "disabled",
  });
});
