import type { Page } from "@playwright/test";
import { expect, shellUser, test } from "./fixtures";

// H12

const text = (en: string) => ({ en, es: en, gl: en });
const options = (...names: string[]) => names.map((name) => ({ value: name, label: text(name) }));
const field = (key: string, kind: string, label: string, extra = {}) => ({
  key,
  kind,
  label: text(label),
  required: true,
  section_key: "personal",
  ...extra,
});

const template = [
  field("document", "text", "ID document", {
    help_text: text("As it appears on your academic file."),
  }),
  field("birth", "birth_year", "Birth year"),
  field("gender", "select", "Gender", { options: options("Woman", "Man", "Other") }),
  field("phone", "phone", "Phone number"),
  field("origin", "city", "City of origin", { help_text: text("Choose the closest available.") }),
  field("university", "university", "University", { section_key: "academic" }),
  field("graduation", "select", "Graduation year", {
    section_key: "academic",
    options: options(...Array.from({ length: 12 }, (_, i) => String(2026 + i))),
  }),
  field("languages", "multiselect", "Languages", {
    section_key: "academic",
    required: false,
    options: options("Rust", "Go", "Python"),
  }),
  field("why", "textarea", "Why do you want to come?", { section_key: "academic" }),
  field("shirt_size", "select", "T-shirt size", {
    section_key: "__logistics__",
    options: options("S", "M", "L"),
  }),
  field("food_intolerances", "multiselect", "Dietary restrictions", {
    section_key: "__logistics__",
    required: false,
    options: options("Gluten", "Lactose"),
  }),
];
const sections = [
  { key: "personal", title: text("Personal information") },
  { key: "academic", title: text("Academic information") },
];

async function openForm(page: Page) {
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/api/me/public-profile" || path === "/api/realtime/stream")
      return route.fallback();
    const form = { ask_shirt_size: true, ask_food_intolerances: true, sections, template };
    const bodies: Record<string, unknown> = {
      "/api/me": shellUser,
      "/api/public/applications/1": {
        id: 1,
        name: "Hacker",
        open_at: null,
        close_at: null,
        ...form,
      },
      "/api/applications/1/response": {
        id: 1,
        application_id: 1,
        status: "draft",
        can_delete_draft: true,
        responses: { document: "00000000T", shirt_size: "M" },
        ...form,
      },
      "/api/public/food-intolerances": { intolerances: [] },
      "/api/public/universities": { universities: [{ id: 1, name: "Universidade da Coruña" }] },
      "/api/me/notifications": { items: [], total: 0 },
    };
    await route.fulfill({ json: bodies[path] ?? {} });
  });
  await page.goto("/my-applications/1");
  await expect(page.getByRole("heading", { name: "Personal information" })).toBeVisible();
}

test("the form names every section, tracks progress and keeps Submit in view", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openForm(page);
  await expect(page.getByRole("heading", { name: "Logistics" })).toBeAttached();
  await expect(page.getByRole("button", { name: "Submit application" })).toBeInViewport();
  await expect(page.getByRole("combobox", { name: "Gender" })).toHaveText("Select…");

  const index = page.getByRole("complementary").filter({ hasText: "Sections" });
  await expect(index.getByRole("button", { name: /Personal information/ })).toContainText("1/5");
  const rule = (name: string) =>
    page
      .getByRole("heading", { name, exact: true })
      .evaluate((node) => node.parentElement?.parentElement?.getBoundingClientRect().bottom);
  await expect(async () => {
    const [index, main] = [await rule("Sections"), await rule("Personal information")];
    expect(Math.abs((index ?? 0) - (main ?? 0))).toBeLessThan(0.5);
  }).toPass();

  await index.getByRole("button", { name: /Logistics/ }).click();
  await expect(page.getByRole("combobox", { name: "T-shirt size" })).toBeInViewport();

  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(index.getByRole("button", { name: /Personal information/ })).toContainText(
    "Has answers to fix",
  );
});

test("the form fits a phone without sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openForm(page);
  await expect(page.getByRole("button", { name: "Submit application" })).toBeInViewport();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
});

// docs/design-web.md § Lists that open
test("every field that opens a list looks, presses and opens the same way", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await openForm(page);
  const seen = [];
  for (const name of ["Gender", "University", "Languages"]) {
    // An open Select hides the page from roles, so the trigger is held by element.
    const trigger = await page.getByRole("combobox", { name }).elementHandle();
    if (!trigger) throw new Error(`No trigger for ${name}`);
    const box = async () => (await trigger.boundingBox()) ?? Promise.reject(new Error(name));
    await trigger.evaluate((node) => node.scrollIntoView({ block: "center" }));
    const closed = await trigger.evaluate((node) => {
      const { borderColor, backgroundColor, borderRadius, height, boxShadow } =
        getComputedStyle(node);
      return { borderColor, backgroundColor, borderRadius, height, boxShadow };
    });
    await trigger.hover();
    const rest = await box();
    await page.mouse.down();
    await page.waitForTimeout(250);
    const pressed = await box();
    expect(pressed.width, `${name} keeps its width while pressed`).toBe(rest.width);
    await page.mouse.up();
    const list = page.locator(
      '[data-slot="select-content"][data-state="open"], [data-slot="combobox-content"][data-state="open"]',
    );
    await expect(list).toBeVisible();
    await list.evaluate((node) =>
      Promise.all(node.getAnimations().map((animation) => animation.finished)),
    );
    const opened = await list.boundingBox();
    if (!opened) throw new Error("The list has no box");
    const style = await list.evaluate((node) => {
      const { animationName, animationDuration, borderRadius, backgroundColor, boxShadow } =
        getComputedStyle(node);
      const zoom = getComputedStyle(node).getPropertyValue("--tw-enter-scale");
      return { animationName, animationDuration, borderRadius, backgroundColor, boxShadow, zoom };
    });
    const row = await page
      .getByRole("option")
      .first()
      .evaluate((node) => {
        const { height, paddingLeft, borderRadius } = getComputedStyle(node);
        return { height, paddingLeft, borderRadius };
      });
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await page.mouse.move(0, 0);
    await page.locator("h1").evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await page.waitForTimeout(250);
    seen.push({
      gap: Math.round(opened.y - rest.y - rest.height),
      left: Math.round(opened.x - rest.x),
      width: Math.round(opened.width - rest.width),
      style,
      row,
      closed,
    });
  }
  expect(seen[0]).toMatchObject({ gap: 4, left: 0, width: 0 });
  expect(seen[1]).toEqual(seen[0]);
  expect(seen[2]).toEqual(seen[0]);
});
