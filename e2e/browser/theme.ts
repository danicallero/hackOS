import type { Page } from "@playwright/test";

/** Switches theme as another tab of the app would, so its state, charts and embedded pages follow. */
export async function setTheme(page: Page, theme: "light" | "dark") {
  await page.evaluate((value) => {
    localStorage.setItem("theme", value);
    // The browser tells every other document of the origin, embedded ones too, but not this one.
    dispatchEvent(new StorageEvent("storage", { key: "theme", newValue: value }));
  }, theme);
  const { origin } = new URL(page.url());
  await Promise.all(
    page
      .frames()
      .filter((frame) => frame.url().startsWith(origin))
      .map((frame) => frame.locator(`html.${theme}`).waitFor({ state: "attached" })),
  );
}
