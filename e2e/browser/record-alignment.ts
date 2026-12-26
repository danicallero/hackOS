import type { Page } from "@playwright/test";
import { expect } from "./fixtures";

/** docs/design-web.md, side-by-side columns: a record's first property shares its line with the main column. */
export async function expectPanelLevel(page: Page, name: string) {
  await expect(async () => {
    const [main, panel] = await page.evaluate(() => {
      const aside = document.querySelector("main aside:has(dl)");
      const middle = (element?: Element | null) => {
        if (!element) return Number.NaN;
        const { top, height } = element.getBoundingClientRect();
        return top + height / 2;
      };
      const first = [
        ...(aside?.nextElementSibling?.querySelectorAll("input, button, h2, h3, p") ?? []),
      ].find((element) => element.getBoundingClientRect().height > 8);
      return [middle(first), middle(aside?.querySelector("dt"))];
    });
    expect(Math.abs(main - panel), `${name}: ${main} beside ${panel}`).toBeLessThanOrEqual(1);
  }).toPass({ timeout: 10_000 });
}
