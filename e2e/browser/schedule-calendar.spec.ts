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

const centre = (box: { y: number; height: number }) => box.y + box.height / 2;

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
  // H59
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
  // The planner scrolls inside its own viewport.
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
  // H59: the Undo toast covers the bottom centre until it expires.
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
  await expect(page.locator("#schedule-starts")).toHaveValue("13 Oct 2026");
  await expect(page.locator("#schedule-ends")).toHaveValue("13 Oct 2026");
  await expect(page.getByRole("dialog").locator("input[data-part=time]").nth(0)).toHaveValue(
    "09:30",
  );
  await expect(page.getByRole("dialog").locator("input[data-part=time]").nth(1)).toHaveValue(
    "10:30",
  );
  await page.screenshot({
    path: "artifacts/schedule-calendar-create.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.locator("#schedule-title").fill("New workshop");
  await page.getByRole("dialog").getByRole("button", { name: "Add item", exact: true }).click();
  await expect(page.getByRole("button", { name: /^New workshop,/ })).toBeVisible();
  await page.getByRole("button", { name: /^Opening workshop,/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator("#schedule-title")).toHaveValue("Opening workshop");
  await page.getByRole("dialog").locator("input[data-part=time]").first().fill("09:30");
  await page.getByRole("dialog").getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Undo", exact: true })).toBeVisible();
});

test("an activity can be dragged onto another day", async ({ page, isMobile }) => {
  const { updates } = await setup(page, true);
  if (isMobile) {
    await page.getByRole("button", { name: "Add day", exact: true }).click();
    await page.getByRole("dialog", { name: "Add day" }).getByText("14", { exact: true }).click();
  } else await page.getByLabel("Add day").fill("2026-10-14");
  const second = page.getByRole("button", { name: /^Parallel session,/ });
  const item = await second.boundingBox();
  const next = await page.locator("[data-calendar-track]").nth(1).boundingBox();
  if (!item || !next) throw new Error("Missing calendar columns");
  await page.mouse.move(item.x + item.width / 2, item.y + item.height / 2);
  await page.mouse.down();
  // Sideways only, so the hour is kept.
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

test("a dragged activity shows its new time and stays there while it saves", async ({ page }) => {
  await setup(page, true);
  let finish = () => {};
  const saving = new Promise<void>((resolve) => {
    finish = resolve;
  });
  let fail = false;
  await page.route("**/api/schedule/*", async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    await saving;
    if (fail) return route.fulfill({ status: 500, json: { error: "internal_error" } });
    return route.fallback();
  });
  fail = true;
  const second = page.getByRole("button", { name: /^Parallel session,/ });
  await second.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const box = (await second.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 48, { steps: 4 });
  await expect(page.locator("[data-calendar-preview]")).toContainText("11:30–13:30");
  await page.screenshot({ path: "artifacts/schedule-calendar-drag.png", animations: "disabled" });
  await page.mouse.up();
  await expect(second).toHaveAccessibleName(/11:30–.*13:30/);
  finish();
  await expect(second).toHaveAccessibleName(/11:00–.*13:00/);
});

test("the calendar scrolls while something is held at its edge", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await setup(page, true);
  const grid = page.locator("[data-time-grid]");
  await grid.evaluate((element) => element.scrollTo(0, 0));
  const first = page.getByRole("button", { name: /^Opening workshop,/ });
  const item = (await first.boundingBox())!;
  const box = (await grid.boundingBox())!;
  await page.mouse.move(item.x + item.width / 2, item.y + 30);
  await page.mouse.down();
  await page.mouse.move(item.x + item.width / 2, box.y + box.height - 6, { steps: 4 });
  await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(60);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator("[data-calendar-preview]")).toHaveCount(0);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 700 } });

  test("the calendar controls take one row and the legend one line", async ({ page }) => {
    // The calendar opens on the current month.
    await page.clock.setFixedTime("2026-10-13T08:00:00.000Z");
    const { items } = await setup(page, true);
    for (const [index, type] of ["meal", "talk", "ceremony", "games", "deadline"].entries())
      items.push({
        ...sample(10 + index, type, "2026-10-13T14:00:00.000Z", "2026-10-13T15:00:00.000Z"),
        type,
      });
    await page.reload();
    const view = (await page.getByRole("radio", { name: "Calendar" }).locator("..").boundingBox())!;
    const day = (await page.getByRole("button", { name: "Add day" }).boundingBox())!;
    expect(Math.abs(centre(view) - centre(day))).toBeLessThan(2);
    const legend = page.getByRole("list").filter({ hasText: "Ceremony" });
    expect((await legend.boundingBox())!.height).toBeLessThan(28);
    expect(await legend.evaluate((list) => list.scrollWidth > list.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: "artifacts/schedule-calendar-mobile.png" });
    await page.getByRole("button", { name: "Add day" }).click();
    await page.locator("[data-day='2026-10-15']").click();
    await expect(page.locator("[data-calendar-track]")).toHaveCount(2);
  });

  test("a swipe scrolls, a tap opens and a hold moves the activity", async ({ page }, info) => {
    test.skip(info.project.name !== "chromium", "Touch input goes through the DevTools protocol");
    const { updates } = await setup(page, true);
    const grid = page.locator("[data-time-grid]");
    const first = page.getByRole("button", { name: /^Opening workshop,/ });
    await grid.evaluate((element) => element.scrollTo(0, 0));
    const client = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: y === undefined ? [] : [{ x, y }],
      });
    let box = (await first.boundingBox())!;
    const x = box.x + box.width / 2;
    const slide = async (from: number, to: number) => {
      for (let step = 1; step <= 10; step += 1)
        await send("touchMove", from + ((to - from) * step) / 10);
    };
    await grid.evaluate((element) =>
      element.addEventListener("scrollend", () => element.setAttribute("data-settled", ""), {
        once: true,
      }),
    );
    // Waiting for the touch to be answered can take a busy machine as long as a hold.
    await Promise.all([send("touchStart", box.y + 60), slide(box.y + 60, box.y - 40)]);
    await send("touchEnd");
    await expect.poll(() => grid.evaluate((element) => element.scrollTop)).toBeGreaterThan(40);
    expect(updates).toHaveLength(0);
    // At the end of the calendar the position holds while the momentum still runs.
    await expect(grid).toHaveAttribute("data-settled", "");

    await grid.evaluate((element) => element.scrollTo(0, 0));
    box = (await first.boundingBox())!;
    await send("touchStart", box.y + 60);
    await expect(page.locator("[data-calendar-preview]")).toBeVisible();
    const held = await grid.evaluate((element) => element.scrollTop);
    await slide(box.y + 60, box.y + 108);
    await page.screenshot({ path: "artifacts/schedule-calendar-touch.png" });
    await send("touchEnd");
    await expect.poll(() => updates.length).toBe(1);
    expect(updates[0]).toMatchObject({ startsAt: "2026-10-13T10:30:00.000Z" });
    expect(await grid.evaluate((element) => element.scrollTop)).toBe(held);

    await first.tap();
    await expect(page.getByRole("dialog")).toBeVisible();
  });
});
