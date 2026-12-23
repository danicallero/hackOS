import type { Page } from "@playwright/test";

/** The app switches theme without transitions; a class set by hand fades, and an audit mid-fade reads neither theme. */
export async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate(async (dark) => {
    document.documentElement.classList.toggle("dark", dark);
    await Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => animation instanceof CSSTransition)
        .map((animation) => animation.finished),
    );
  }, theme === "dark");
}
