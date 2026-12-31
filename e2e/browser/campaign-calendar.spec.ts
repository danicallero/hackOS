import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

type Item = { id: number; name: string; plannedOn: string | null };
type Recorded = {
  recordedAt: string;
  responses: Record<string, { status: number; body: { items: Item[]; total: number } }>;
};
const HERE = dirname(fileURLToPath(import.meta.url));
const recorded: Recorded = JSON.parse(readFileSync(resolve(HERE, "screens.json"), "utf8"));
const LIST = "/api/campaigns/deliveries";

async function open(page: Page, extra: Item[] = []) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(recorded.recordedAt);
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  const plans: { path: string; plannedOn: string | null }[] = [];
  await page.route("**/api/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/realtime/stream") return;
    if (url.pathname.endsWith("/plan")) {
      const { plannedOn } = route.request().postDataJSON();
      plans.push({ path: url.pathname, plannedOn });
      return route.fulfill({ json: { ...undated()[1], plannedOn } });
    }
    const answer = recorded.responses[url.pathname + url.search];
    if (!answer) {
      return route.fulfill({ status: 404, json: { error: { code: "not_found", message: "" } } });
    }
    if (url.pathname !== LIST) return route.fulfill({ status: answer.status, json: answer.body });
    const last = plans.at(-1)?.plannedOn ?? null;
    const items = [...answer.body.items, ...(url.searchParams.has("from") ? extra : [])];
    const moved = undated()[1];
    const json =
      url.searchParams.get("dated") === "false"
        ? items.filter(({ id }) => !last || id !== moved.id)
        : last
          ? [...items, { ...moved, plannedOn: last }]
          : items;
    return route.fulfill({ json: { items: json, total: json.length } });
  });
  await page.goto("/campaigns");
  return plans;
}
const undated = () => recorded.responses[`${LIST}?dated=false&limit=20&offset=0`].body.items;
const dayCell = (page: Page, day: string) =>
  page.locator("td", { has: page.locator(`time[datetime="${day}"]`) });

// #1420
test("a draft without a day is dragged to one, and undone", async ({ page }) => {
  const plans = await open(page);
  const { name } = undated()[1];
  const waiting = page.getByRole("region", { name: "No date yet" });
  const draft = waiting.getByRole("link", { name });
  const cell = dayCell(page, "2027-01-20");
  const [from, to] = [await draft.boundingBox(), await cell.boundingBox()];
  if (!from || !to) throw new Error("Both are on the screen");

  await page.mouse.move(from.x + 30, from.y + 15);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 6 });
  await page.mouse.move(to.x + 40, to.y + 60, { steps: 6 });
  await expect(cell).toHaveCSS("outline-style", "dashed");
  await page.mouse.up();
  await expect(cell.getByRole("link", { name })).toBeVisible();
  await expect(waiting.getByRole("link", { name })).toHaveCount(0);
  expect(plans).toEqual([{ path: expect.stringMatching(/\/5\/plan$/), plannedOn: "2027-01-20" }]);
  // Letting go must not open it as a click would.
  await expect(page).toHaveURL(/\/campaigns$/);

  await page.keyboard.press("ControlOrMeta+z");
  await expect(waiting.getByRole("link", { name })).toBeVisible();
  expect(plans.at(-1)?.plannedOn).toBeNull();
});

test("a day that has a draft still creates another one from its free space", async ({ page }) => {
  await open(page);
  const cell = dayCell(page, "2027-01-14");
  await cell.getByRole("button").click({ position: { x: 60, y: 8 } });
  const dialog = page.getByRole("dialog", { name: /14 January 2027/ });
  await expect(dialog.getByRole("radio", { name: "Email" })).toBeChecked();
  await expect(dialog.getByRole("button", { name: "Create" })).toBeVisible();
});

/** Seven on one day, with names longer than the column. */
const busyDay = () =>
  Array.from({ length: 7 }, (_, index) => ({
    ...undated()[0],
    id: 900 + index,
    name: `Applications announcement number ${index + 1}`,
    plannedOn: "2027-01-20",
  }));

test("a busy day folds what does not fit and opens in place", async ({ page }) => {
  await open(page, busyDay());
  const cell = dayCell(page, "2027-01-20");
  await expect(cell.getByRole("link")).toHaveCount(3);
  await cell.getByRole("button", { name: /^4 more/ }).click();
  await expect(cell.getByRole("link")).toHaveCount(7);
  await cell.getByRole("button", { name: /^Show less/ }).click();
  await expect(cell.getByRole("link")).toHaveCount(3);
});

for (const [width, layout] of [
  [1440, "table"],
  [1280, "table"],
  [1024, "table"],
  [768, "list"],
  [390, "list"],
] as const) {
  test(`at ${width} px the month is a ${layout} and no name leaves its box`, async ({ page }) => {
    await open(page, busyDay());
    await page.setViewportSize({ width, height: 900 });
    const table = page.getByRole("table", { name: /January 2027/ });
    const heading = page.getByRole("heading", { name: /^Wednesday,? 20 January$/ });
    await expect(layout === "table" ? table : heading).toBeVisible();
    await expect(layout === "table" ? heading : table).toHaveCount(0);
    const wide = await page
      .locator("main a[href*='/deliveries/'] > span:visible")
      .evaluateAll((boxes) => boxes.filter((box) => box.scrollWidth > box.clientWidth).length);
    expect(wide).toBe(0);
  });
}

// H55: on a dialog, what sticks to its foot has the color of the dialog.
test("the pager of a list in a dialog has no band of another color", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Create", exact: true }).click();
  const colors = await page.getByRole("dialog").evaluate((dialog) => {
    const pager = document.createElement("div");
    pager.className = "list-pager";
    dialog.append(pager);
    const read = (element: Element) => getComputedStyle(element).backgroundColor;
    return { pager: read(pager), dialog: read(dialog) };
  });
  expect(colors.pager).toBe(colors.dialog);
});
