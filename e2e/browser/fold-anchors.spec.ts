import type { Page } from "@playwright/test";
import { DESIGN_SYSTEM_ENTRIES } from "../../apps/web/src/lib/design-system-registry";
import { expect, shellUser, test } from "./fixtures";

// H72, H55
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => localStorage.setItem("hackos.cookie-notice.dismissed", "true"));
  await page.route("**/api/me", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(shellUser) }),
  );
});

const open = async (page: Page, address: string) => {
  await page.goto(`/design-system?view=${address}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
};

/**
 * How far each fold's text starts from its block, and its chevron ends from the row's edge. A fold
 * with a hover fills its row, so it sets everything in by the same amount.
 */
const foldEdges = (page: Page) =>
  page.locator("[data-example] button[aria-expanded]:visible").evaluateAll((buttons) => {
    // Adding 0 turns the -0 of a tiny negative into 0, which `toEqual` tells apart.
    const tenths = (px: number) => Math.round(px * 10) / 10 + 0;
    return buttons.map((button) => {
      const block = button.closest("[data-slot=collapsible], [data-slot=accordion-item]");
      const text = document.createTreeWalker(button, NodeFilter.SHOW_TEXT).nextNode();
      if (!block || !text) return { start: 0, content: 0, end: 0, clearOfRing: true };
      const row = button.closest("[data-slot=collapsible-row]");
      const inset = row ? Number.parseFloat(getComputedStyle(row).paddingLeft) : 0;
      const range = document.createRange();
      const startOf = (node: Node) => {
        range.selectNodeContents(node);
        return range.getBoundingClientRect().left;
      };
      const box = block.getBoundingClientRect();
      const content = block.querySelector(
        "[data-slot=collapsible-content] p, [data-slot=accordion-content] > div",
      );
      const chevron = (row ?? button).querySelector(":scope > svg")?.getBoundingClientRect();
      const wide = row !== null || button.matches("[data-slot=accordion-trigger]");
      const right = wide ? box.right : button.getBoundingClientRect().right;
      return {
        start: tenths(startOf(text) - box.left - inset),
        content: content ? tenths(startOf(content) - box.left - inset) : 0,
        end: tenths((chevron?.right ?? right) - right + inset),
        clearOfRing: !wide || startOf(text) - (row ?? button).getBoundingClientRect().left >= 4,
      };
    });
  });

const FLUSH = { start: 0, content: 0, end: 0, clearOfRing: true };

for (const view of ["collapsible", "disclosure", "disclosure-button"])
  test(`${view}: text, line, content and chevron share their edges in every state`, async ({
    page,
  }) => {
    await open(page, view);
    const check = async () => {
      // A chevron measures wider while it turns.
      await expect(async () => {
        const edges = await foldEdges(page);
        expect(edges.length).toBeGreaterThan(0);
        expect(edges).toEqual(edges.map(() => FLUSH));
      }).toPass({ timeout: 5000 });
    };
    await check();
    const button = page.locator("[data-example] button[aria-expanded]:visible").first();
    const before = await button.boundingBox();
    await button.hover();
    await check();
    await button.press("Enter");
    await check();
    expect(await button.boundingBox()).toEqual(before);
    const disabled = page.getByRole("switch", { name: "disabled" });
    if (await disabled.count()) {
      await disabled.click();
      await expect(button).toBeDisabled();
      await check();
    }
  });

test("accordion: opening a block leaves the button just pressed where it was", async ({ page }) => {
  await open(page, "disclosure");
  const buttons = page.locator("[data-example] [data-slot=accordion-trigger]:visible");
  await expect(buttons.nth(0)).toHaveAttribute("aria-expanded", "true");
  const next = buttons.nth(1);
  // At the edge of the screen the click itself would scroll the page.
  await next.evaluate((button) => button.scrollIntoView({ block: "center" }));
  const before = await next.boundingBox();
  await next.click();
  await expect(next).toHaveAttribute("aria-expanded", "true");
  await expect(buttons.nth(0)).toHaveAttribute("aria-expanded", "true");
  expect(await next.boundingBox()).toEqual(before);
});

const SECTIONS = [
  ["button", "position"],
  ["disclosure", "guidelines"],
  ["writing", "tone"],
  ["colour", "charts"],
  ["colour", "destructive"],
] as const;

for (const width of [390, 1440])
  test(`a link to a section lands on it, below the top bar, at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    for (const [view, section] of SECTIONS) {
      expect(DESIGN_SYSTEM_ENTRIES.some((entry) => entry.id === view)).toBe(true);
      await page.goto("about:blank");
      await open(page, `${view}#${section}`);
      const bar = (await page.locator("[data-public-top-bar]").boundingBox())?.height ?? 0;
      await expect
        .poll(async () => ((await page.locator(`#${section}`).boundingBox())?.y ?? 0) - bar)
        .toBeGreaterThanOrEqual(8);
      await expect
        .poll(async () => ((await page.locator(`#${section}`).boundingBox())?.y ?? 0) - bar)
        .toBeLessThan(140);
    }
  });

test("a tab chosen after a section link survives a reload", async ({ page }) => {
  await open(page, "collapsible#props");
  await expect(page.getByRole("tab", { name: "Props" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("tab", { name: "Examples" }).click();
  await expect(page).toHaveURL(/part=examples$/);
  await page.reload();
  await expect(page.getByRole("tab", { name: "Examples" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("the link above the title opens the head of the family from its top", async ({ page }) => {
  await open(page, "collapsible");
  await page.getByRole("main").getByRole("link", { name: "Accordion", exact: true }).last().click();
  await expect(page.getByRole("heading", { level: 1, name: "Accordion" })).toBeInViewport();
});
