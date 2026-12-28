import { CAPABILITIES } from "../../packages/shared/src/capabilities";
import { expect, shellUser, test } from "./fixtures";

const label = (en: string) => ({ en, es: en, gl: en });

test.use({ hasTouch: true, viewport: { width: 390, height: 1000 }, reducedMotion: "reduce" });

type Point = { x: number; y: number };

test.beforeEach(async ({ page }, info) => {
  test.skip(info.project.name !== "chromium", "Touch input goes through the DevTools protocol");
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
});

async function touchDrag(page: import("@playwright/test").Page, from: Point, to: Point) {
  const client = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", points: Point[]) =>
    client.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  await send("touchStart", [from]);
  for (let step = 1; step <= 12; step += 1) {
    await send("touchMove", [
      {
        x: from.x + ((to.x - from.x) * step) / 12,
        y: from.y + ((to.y - from.y) * step) / 12,
      },
    ]);
  }
  return () => send("touchEnd", []);
}

const centre = (box: { x: number; y: number; width: number; height: number } | null): Point => ({
  x: box!.x + box!.width / 2,
  y: box!.y + box!.height / 2,
});

test("a queue is reordered with a finger and keeps the new order while it saves (H46)", async ({
  page,
}, info) => {
  const entries = ["Alpha", "Beta", "Gamma"].map((repo_name, i) => ({
    id: i + 1,
    repo_id: i + 1,
    repo_name,
    challenge_id: 1,
    queue_name: "Main",
    status: "waiting",
    position: i + 1,
    called_at: null,
    assigned_room_id: null,
    room_name: null,
    queued_challenge_ids: [1],
    has_review: false,
    review_status: null,
  }));
  let moved: { path: string; body: unknown } | null = null;
  let finish = () => {};
  const saving = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities: [CAPABILITIES.QUEUE_ADMIN] } });
    if (path.endsWith("/move-to")) {
      moved = { path, body: route.request().postDataJSON() };
      await saving;
      return route.fulfill({ json: {} });
    }
    if (path === "/api/queue/groups") return route.fulfill({ json: { groups: [] } });
    if (path.startsWith("/api/queue/groups/1"))
      return route.fulfill({
        json: { group: { id: 1, display_name: "Main" }, challenges: [], rooms: [], entries },
      });
    return route.fulfill({ json: {} });
  });
  await page.goto("/queue/queues/1");
  const rows = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("link", { name: /^(Alpha|Beta|Gamma)$/ }) });
  await expect(rows).toHaveCount(3);
  const handle = (team: string) =>
    page.getByRole("button", { name: new RegExp(`${team}.*reorder|reorder.*${team}`, "i") });
  await handle("Alpha").scrollIntoViewIfNeeded();
  const drop = await touchDrag(
    page,
    centre(await handle("Alpha").boundingBox()),
    centre(await handle("Beta").boundingBox()),
  );
  await page.screenshot({ path: info.outputPath("queue-drag.png") });
  await drop();
  await expect
    .poll(() => moved)
    .toEqual({ path: "/api/queue/entries/1/move-to", body: { position: 2 } });
  await expect(rows.first()).toContainText("Beta");
  await expect(rows.nth(1)).toContainText("Alpha");
  finish();
});

test("a question and a section are moved with a finger (H11)", async ({ page }, info) => {
  const form = {
    id: 1,
    name: "Participants",
    template: [
      { key: "a", label: label("Alpha"), kind: "text", required: false, section_key: "one" },
      { key: "b", label: label("Beta"), kind: "text", required: false, section_key: "two" },
      { key: "c", label: label("Gamma"), kind: "text", required: false, section_key: "two" },
    ],
    sections: [
      { key: "one", title: label("One") },
      { key: "two", title: label("Two") },
    ],
    grants_role_ids: [],
    description: null,
    open_at: null,
    close_at: null,
    capacity: null,
    confirmation_window_hours: 48,
    ask_shirt_size: false,
    ask_food_intolerances: false,
    current_form_version: 1,
    has_confirmed_responses: false,
  };
  let saved: typeof form | null = null;
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({
        json: { ...shellUser, capabilities: [CAPABILITIES.APPLICATIONS_MANAGE] },
      });
    if (path === "/api/applications/1") {
      if (route.request().method() === "PATCH") saved = route.request().postDataJSON();
      return route.fulfill({ json: { ...form, ...saved } });
    }
    if (path === "/api/roles") return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });
  await page.goto("/applications/1?tab=builder");
  await page.getByRole("button", { name: "Edit: Alpha", exact: true }).click();
  await expect(page.getByRole("button", { name: "Collapse question" })).toBeVisible();
  const question = page.getByRole("button", { name: "Drag to reorder", exact: true });
  await expect(question).toHaveCount(3);
  // A click may or may not scroll the page. Unscrolled, the drop is near the bottom of the window,
  // where the page scrolls by itself and moves the rows under the finger.
  await page
    .locator("[data-field-id]")
    .first()
    .evaluate((node) => window.scrollBy({ top: node.getBoundingClientRect().top - 100 }));
  const from = centre(await question.first().boundingBox());
  // Where Gamma is once Alpha has closed.
  const editor = (await page.locator("[data-field-id]").first().boundingBox())!;
  const gamma = centre(await question.nth(2).boundingBox());
  const to = { x: gamma.x, y: gamma.y - (editor.height - 56) };
  let drop = await touchDrag(page, from, to);
  // An open question closes as it is picked up and travels as a row.
  await expect(page.getByRole("button", { name: "Collapse question" })).toHaveCount(0);
  const preview = page.locator("[inert][aria-hidden=true]");
  expect((await preview.boundingBox())!.height).toBeLessThan(80);
  await expect
    .poll(async () => Math.abs(centre(await preview.boundingBox()).y - to.y))
    .toBeLessThan(4);
  await page.screenshot({ path: info.outputPath("question-drag.png") });
  await drop();
  const second = page.getByRole("region", { name: "Two", exact: true });
  await expect(second.getByRole("button", { name: /^Edit: / })).toHaveText([
    /Beta/,
    /Alpha/,
    /Gamma/,
  ]);

  const section = page.getByRole("button", { name: "Drag section to reorder", exact: true });
  drop = await touchDrag(
    page,
    centre(await section.nth(1).boundingBox()),
    centre(await section.first().boundingBox()),
  );
  await page.screenshot({ path: info.outputPath("section-drag.png") });
  await drop();
  await expect(async () => {
    await page.getByRole("button", { name: "Save questions", exact: true }).click();
    expect(saved?.sections.map((s) => s.key)).toEqual(["two", "one"]);
  }).toPass();
});

test("an open judging criterion closes and moves with the mouse, even scrolled past its top (H44)", async ({
  page,
}) => {
  const criterion = (key: string) => ({
    key,
    kind: "single_choice",
    label: label(key),
    required: true,
  });
  const options = Array.from({ length: 20 }, (_, i) => ({ value: `o${i}`, label: label(`O${i}`) }));
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile") return route.fallback();
    if (path === "/api/me")
      return route.fulfill({ json: { ...shellUser, capabilities: [], isSponsorRep: true } });
    if (path === "/api/challenges/1")
      return route.fulfill({
        json: {
          id: 1,
          title: "Best hack",
          description: "",
          criteria: "",
          prizes: [],
          judging_panel_criteria: ["Impact", "Design", "Track"].map((key) => ({
            ...criterion(key),
            options,
          })),
          title_i18n: null,
          description_i18n: null,
          criteria_i18n: null,
          target_seconds_per_team: 300,
          max_in_waiting_area: 2,
          scoring: "each_judge",
          evaluation_started: false,
          visibility: "hidden",
          available_from: null,
        },
      });
    if (path === "/api/challenges/1/winners") return route.fulfill({ json: { winners: [] } });
    return route.fulfill({ json: { items: [], total: 0, repos: [] } });
  });
  await page.goto("/challenges/1?tab=judging");
  const settings = page.getByRole("button", { name: /^Settings of / });
  await page.getByRole("button", { name: "Settings of Design", exact: true }).click();
  await page.getByRole("button", { name: "Add option" }).scrollIntoViewIfNeeded();
  await expect(settings.nth(1)).toHaveAttribute("aria-expanded", "true");
  const handle = page.getByRole("button", { name: "Drag to reorder", exact: true }).nth(1);
  const row = page.getByRole("group", { name: "Design", exact: true });
  await handle.scrollIntoViewIfNeeded();
  const start = centre(await handle.boundingBox());
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x, start.y + 10, { steps: 3 });
  // It closes as it is picked up and travels as a row, under the pointer.
  await expect(settings.nth(1)).toHaveAttribute("aria-expanded", "false");
  const { height } = (await row.boundingBox())!;
  expect(height).toBeLessThan(120);
  await expect
    .poll(async () => Math.abs(centre(await row.boundingBox()).y - start.y - 10))
    .toBeLessThan(4);
  const track = (await page.getByRole("group", { name: "Track", exact: true }).boundingBox())!;
  await page.mouse.move(start.x, centre(track).y - 2 * height, { steps: 10 });
  await page.mouse.up();
  await expect
    .poll(() => settings.evaluateAll((all) => all.map((one) => one.getAttribute("aria-label"))))
    .toEqual(["Settings of Design", "Settings of Impact", "Settings of Track"]);
});
