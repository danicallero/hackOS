import type { Page } from "@playwright/test";
import { expect, shellUser, test } from "./fixtures";

// H55: /design-system?view=motion, docs/design/ui-standard.md §5
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("hackos-language", "en");
    localStorage.setItem("hackos.cookie-notice.dismissed", "true");
  });
  await page.route("**/api/me", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify(shellUser) }),
  );
});

const open = async (page: Page, address: string) => {
  await page.goto(`/design-system?view=${address}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
};

const MOVES = /all|transform|translate|scale|rotate|width|height|inset|top|left|right|margin/;

const movingTransitions = (page: Page) =>
  page.evaluate((source) => {
    const moves = new RegExp(source);
    return [...document.querySelectorAll("body *")]
      .filter((element) => {
        const style = getComputedStyle(element);
        return (
          Number.parseFloat(style.transitionDuration) > 0.01 && moves.test(style.transitionProperty)
        );
      })
      .map((element) => element.getAttribute("data-slot") ?? element.outerHTML.slice(0, 80));
  }, MOVES.source);

for (const view of ["switch", "collapsible", "disclosure", "page-section", "button", "progress"])
  test(`${view}: nothing changes place under reduced motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, view);
    expect(await movingTransitions(page)).toEqual([]);
  });

const slowDown = (page: Page) =>
  page.addStyleTag({
    content:
      ":root { --motion-instant: 2s !important; --motion-fast: 2s !important; --motion-base: 2s !important; --motion-slow: 2s !important; --motion-travel: 2s !important; }",
  });

/** The largest step between two frames while it opens, is closed halfway and leaves. */
const largestStep = (page: Page, selector: string, property: "opacity" | "translate") =>
  page.evaluate(
    async ([target, name]) => {
      const seen: number[] = [];
      const start = performance.now();
      let closed = false;
      await new Promise<void>((done) => {
        const tick = () => {
          const element = document.querySelector(target);
          const at = performance.now() - start;
          if (element) {
            const value = getComputedStyle(element).getPropertyValue(name);
            seen.push(
              name === "opacity" ? Number(value) : (Number.parseFloat(value.slice(5)) || 0) / 100,
            );
          }
          if (!closed && at > 300) {
            closed = true;
            document.activeElement?.dispatchEvent(
              new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
            );
          }
          at < 900 ? requestAnimationFrame(tick) : done();
        };
        tick();
      });
      return Math.max(...seen.slice(1).map((value, index) => Math.abs(value - seen[index])));
    },
    [selector, property] as const,
  );

for (const [view, slot, property] of [
  ["dropdown-menu", "dropdown-menu-content", "opacity"],
  ["popover", "popover-content", "opacity"],
  ["modal", "dialog-content", "opacity"],
  ["sheet", "sheet-content", "translate"],
] as const)
  test(`${view}: closed halfway, it leaves from where it is`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await open(page, view);
    await slowDown(page);
    await page.locator("[data-example] button[aria-haspopup]:visible").first().click();
    await expect(page.locator(`[data-slot=${slot}]`)).toBeVisible();
    expect(await largestStep(page, `[data-slot=${slot}]`, property)).toBeLessThan(0.3);
    await expect(page.locator(`[data-slot=${slot}]`)).toHaveAttribute("data-state", "closed");
  });

test("a fold opens and closes through its height", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "motion");
  const button = page
    .locator("[data-slot=collapsible] > button[aria-expanded=false]:visible")
    .first();
  const heights = await button.evaluate(async (element) => {
    const fold = () =>
      element.parentElement?.querySelector<HTMLElement>("[data-slot=collapsible-content]")
        ?.offsetHeight ?? 0;
    const during = async () => {
      const seen: number[] = [];
      (element as HTMLElement).click();
      const start = performance.now();
      while (performance.now() - start < 500) {
        await new Promise(requestAnimationFrame);
        seen.push(fold());
      }
      return seen;
    };
    return [await during(), await during()];
  });
  const full = Math.max(...heights[0]);
  expect(full).toBeGreaterThan(0);
  expect(heights[0].some((height) => height > 0 && height < full)).toBe(true);
  expect(heights[1].some((height) => height > 0 && height < full)).toBe(true);
  expect(heights[1].at(-1)).toBe(0);
});

for (const [view, slot] of [
  ["modal", "dialog-content"],
  ["dropdown-menu", "dropdown-menu-content"],
  ["popover", "popover-content"],
] as const)
  test(`${view}: on its way out, it lets the next click through`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await open(page, view);
    await slowDown(page);
    const trigger = page.locator("[data-example] button[aria-haspopup]:visible").first();
    const layer = page.locator(`[data-slot=${slot}]`);
    await trigger.click();
    await expect(layer).toHaveAttribute("data-state", "open");
    await page.keyboard.press("Escape");
    await expect(layer).toHaveAttribute("data-state", "closed");
    await trigger.click({ timeout: 1000 });
    await expect(layer).toHaveAttribute("data-state", "open");
  });

test("a drawing plays again each time the mouse comes back (H20)", async ({ page, isMobile }) => {
  test.skip(isMobile, "Touch screens have no hover");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "illustrations");
  const drawing = page.locator("[data-art=contacts] svg").first();
  const moving = () =>
    drawing.evaluate(
      (svg) =>
        svg
          .getAnimations({ subtree: true })
          .filter((one) => one instanceof CSSAnimation && one.playState === "running").length,
    );
  await drawing.scrollIntoViewIfNeeded();
  await expect.poll(moving).toBe(0);
  for (const _visit of [1, 2]) {
    await drawing.hover();
    await expect.poll(moving).toBeGreaterThan(0);
    await page.mouse.move(0, 0);
    await expect.poll(moving).toBe(0);
  }
});

test("what a shortcut opens does not animate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "command");
  await page.locator("[data-example] button:visible").first().click();
  for (const slot of ["dialog-content", "dialog-overlay"])
    await expect(page.locator(`[data-slot=${slot}]`)).toHaveCSS("transition-duration", "0s");
});

test("a hint waits, and the next one is just there", async ({ page, isMobile }) => {
  test.skip(isMobile, "Touch screens have no hover");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "tooltip");
  const trigger = page.locator("[data-example] [data-tooltip-trigger]:visible").first();
  await trigger.hover();
  const hint = page.locator("[data-slot=tooltip-content]");
  await expect(hint).toHaveAttribute("data-state", "delayed-open");
  await expect(hint).toHaveCSS("opacity", "1");
  await page.mouse.move(0, 0, { steps: 10 });
  await expect(hint).toHaveCount(0);
  await trigger.focus();
  await expect(hint).toHaveAttribute("data-state", "instant-open");
  await expect(hint).toHaveCSS("transition-duration", "0s");
});

test("the hint of a button that opens a menu leaves with the press", async ({ page, isMobile }) => {
  test.skip(isMobile, "Touch screens have no hover");
  await open(page, "more-menu");
  const button = page
    .locator("[data-example] button[aria-haspopup=menu][aria-label]:visible")
    .first();
  const hint = page.locator("[data-slot=tooltip-content]");
  await button.hover();
  await expect(hint).toHaveCount(1);
  await button.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(hint).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(hint).toHaveCount(0);
  await page.mouse.move(0, 0);
  await button.hover();
  await expect(hint).toHaveCount(1);
});

for (const reducedMotion of ["no-preference", "reduce"] as const)
  test(`a row that leaves lets the ones below close the gap, ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page, "motion");
    await slowDown(page);
    const rows = page.locator("[data-slot=row-list] > li");
    const top = () =>
      rows.nth(0).evaluate((row) => {
        const list = row.parentElement as HTMLElement;
        return row.getBoundingClientRect().top - list.getBoundingClientRect().top;
      });
    const kept = await rows.nth(1).textContent();
    await rows.nth(0).getByRole("button").click();
    await expect(rows.nth(0)).toHaveText(kept ?? "");
    const moving = await rows.nth(0).evaluate((row) => row.getAnimations().length);
    expect(moving).toBe(reducedMotion === "reduce" ? 0 : 1);
    await expect.poll(top, { timeout: 10_000 }).toBeCloseTo(0, 0);
  });

for (const reducedMotion of ["no-preference", "reduce"] as const)
  test(`a team called travels to its new list (H30): ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page, "motion");
    await slowDown(page);
    const row = page.locator("#events li:has([data-travels])").first();
    const moved = await row
      .getByRole("button")
      .first()
      .evaluate(async (button) => {
        (button as HTMLElement).click();
        await new Promise((done) => setTimeout(done, 200));
        return document
          .getAnimations()
          .map((animation) => animation.effect as KeyframeEffect)
          .filter((effect) => (effect.target as HTMLElement).dataset?.travels)
          .filter((effect) => effect.getKeyframes().some((frame) => frame.transform)).length;
      });
    if (reducedMotion === "reduce") expect(moved).toBe(0);
    else expect(moved).toBeGreaterThan(0);
  });

const slides = (page: Page) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .map((animation) => animation.effect as KeyframeEffect)
        .filter((effect) =>
          effect.getKeyframes().some((frame) => /scaleX/.test(`${frame.transform}`)),
        ).length,
  );

for (const reducedMotion of ["no-preference", "reduce"] as const)
  test(`the mark of a segmented control slides to the choice: ${reducedMotion}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await open(page, "segmented-control");
    // Slow enough to be caught halfway.
    await page.addStyleTag({ content: ":root { --motion-base: 20s !important; }" });
    const other = page.locator("[data-example] label:has(input:not(:checked)):visible").first();
    const input = await other.locator("input").elementHandle();
    await other.click();
    expect(await input?.evaluate((element) => (element as HTMLInputElement).checked)).toBe(true);
    expect(await slides(page)).toBe(reducedMotion === "reduce" ? 0 : 1);
  });

for (const reducedMotion of ["no-preference", "reduce"] as const)
  test(`a refused sign-in shakes the card (H4): ${reducedMotion}`, async ({ page }) => {
    await page.unroute("**/api/me");
    await page.route("**/api/**", (route) =>
      route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid" }),
      }),
    );
    await page.emulateMedia({ reducedMotion });
    await page.goto("/login");
    const card = page.locator("[data-auth-card]");
    await expect(card).toBeVisible();
    await card.evaluate((element) => {
      const animate = element.animate.bind(element);
      element.animate = (...given) => {
        element.setAttribute("data-shaken", "");
        return animate(...given);
      };
    });
    await page.locator("input[type=email]").fill("ada@example.test");
    await page.locator("input[type=password]").fill("not-the-password");
    await page.locator("[data-auth-card] button[type=submit]").click();
    await expect(card.getByRole("alert").first()).toBeVisible();
    await expect(card).toHaveCount(1);
    expect(await card.getAttribute("data-shaken")).toBe(reducedMotion === "reduce" ? null : "");
  });
