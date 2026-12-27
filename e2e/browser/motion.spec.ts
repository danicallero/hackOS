import type { Page } from "@playwright/test";
import { expect, shellUser, test } from "./fixtures";

// H55: /design-system?view=motion, docs/ui-standard.md §5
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

test("a fold opens and closes through its height", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "disclosure-button");
  const button = page.locator("[data-example] button[aria-expanded=false]:visible").first();
  const names = await button.evaluate(async (element) => {
    const fold = element.parentElement?.querySelector("[data-slot=collapsible-content]");
    const seen: string[] = [];
    fold?.addEventListener("animationstart", (event) =>
      seen.push((event as AnimationEvent).animationName),
    );
    const settle = () => new Promise((done) => setTimeout(done, 500));
    (element as HTMLElement).click();
    await settle();
    (element as HTMLElement).click();
    await settle();
    return seen;
  });
  expect(names).toEqual(["fold-open", "fold-close"]);
});

test("what a shortcut opens does not animate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "command");
  await page.locator("[data-example] button:visible").first().click();
  await expect(page.locator("[data-slot=dialog-content]")).toHaveCSS("animation-name", "none");
  await expect(page.locator("[data-slot=dialog-overlay]")).toHaveCSS("animation-name", "none");
});

test("a hint takes the tooltip duration, and the next one is instant", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Touch screens have no hover");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page, "tooltip");
  const trigger = page.locator("[data-example] [data-tooltip-trigger]:visible").first();
  await trigger.hover();
  const hint = page.locator("[data-slot=tooltip-content]");
  await expect(hint).toHaveAttribute("data-state", "delayed-open");
  await expect(hint).toHaveCSS("animation-duration", "0.15s");
  await expect(hint).toHaveCSS("animation-timing-function", "cubic-bezier(0.16, 1, 0.3, 1)");
  await page.mouse.move(0, 0, { steps: 10 });
  await expect(hint).toHaveCount(0);
  await trigger.focus();
  await expect(hint).toHaveAttribute("data-state", "instant-open");
  await expect(hint).toHaveCSS("animation-name", "none");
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
