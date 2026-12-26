import type { Page } from "@playwright/test";

/**
 * WebKit on Linux stops answering during the view transition between two account cards. Safari on
 * macOS finishes it. With reduced motion the next card just appears.
 */
export async function skipCardHandover(page: Page) {
  const engine = page.context().browser()?.browserType().name();
  if (engine === "webkit" && process.platform === "linux")
    await page.emulateMedia({ reducedMotion: "reduce" });
}
