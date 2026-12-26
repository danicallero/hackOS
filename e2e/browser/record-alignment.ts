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

/** docs/ui-standard.md §1: a record's picture is as tall as its title and the line under it. */
export async function expectHeaderLevel(page: Page, name: string) {
  await expect(async () => {
    const header = await page.evaluate(() => {
      const rect = (element?: Element | null) => {
        if (!element) return null;
        const { top, bottom, height, left } = element.getBoundingClientRect();
        return { top, bottom, height, left, middle: top + height / 2 };
      };
      const root = document.querySelector('main [data-slot="page-header"]');
      const text = root?.querySelector("h1, h2")?.closest(".heading-row")?.parentElement;
      const title = rect(text?.firstElementChild);
      const line = rect(text?.children[1]);
      return {
        picture: rect(text?.previousElementSibling),
        title,
        line,
        text: title && {
          top: title.top,
          height: (line ?? title).bottom - title.top,
          middle: (title.top + (line ?? title).bottom) / 2,
        },
        arrow: rect(root?.querySelector("[data-back-link]")),
        glyph: rect(root?.querySelector("[data-back-link] svg")),
        sidebar: document.querySelector("main [data-shell-sidebar-trigger]") !== null,
        wide: window.innerWidth >= 768,
      };
    });
    const { picture, title, line, text, arrow, glyph, sidebar, wide } = header;
    if (!picture || !title || !text) throw new Error(`${name}: no picture beside the title`);
    const seen = `${name}: ${JSON.stringify(header)}`;
    expect(Math.abs(picture.height - 50), seen).toBeLessThanOrEqual(1);
    if (text.height > picture.height + 1) {
      expect(Math.abs(text.top - picture.top), seen).toBeLessThanOrEqual(1);
    } else {
      expect(Math.abs(text.middle - picture.middle), seen).toBeLessThanOrEqual(1);
      if (line) expect(Math.abs(text.height - picture.height), seen).toBeLessThanOrEqual(1);
    }
    if (!arrow) return;
    if (wide) {
      expect(Math.abs(arrow.middle - picture.middle), seen).toBeLessThanOrEqual(1);
      return;
    }
    expect(arrow.bottom, seen).toBeLessThanOrEqual(picture.top + 1);
    // With no sidebar control before it, the arrow starts where the picture does.
    if (!sidebar && glyph) {
      expect(Math.abs(glyph.left - picture.left), seen).toBeLessThanOrEqual(4);
    }
  }).toPass({ timeout: 10_000 });
}

/** The first headings of both columns share their line and their rule; a drawing or box shares the top. */
export async function expectColumnsLevel(page: Page, name: string) {
  await expect(async () => {
    const [main, side] = await page.evaluate(() => {
      const aside = document.querySelector("main aside");
      return [aside?.nextElementSibling, aside].map((column) => {
        const first = [...(column?.querySelectorAll("*") ?? [])].find(
          (element) => element.children.length === 0 && element.getBoundingClientRect().height > 8,
        );
        const heading = first?.matches("h2") ? first : null;
        const text = heading?.getBoundingClientRect();
        return {
          top: column?.getBoundingClientRect().top ?? Number.NaN,
          middle: text ? text.top + text.height / 2 : null,
          rule: heading?.closest(".border-b")?.getBoundingClientRect().bottom ?? null,
        };
      });
    });
    const seen = `${name}: ${JSON.stringify([main, side])}`;
    expect(Math.abs(main.top - side.top), seen).toBeLessThanOrEqual(1);
    if (main.middle === null || side.middle === null) return;
    expect(Math.abs(main.middle - side.middle), seen).toBeLessThanOrEqual(1);
    expect(main.rule, seen).not.toBeNull();
    expect(side.rule, seen).not.toBeNull();
    expect(Math.abs((main.rule ?? 0) - (side.rule ?? 0)), seen).toBeLessThanOrEqual(1);
  }).toPass({ timeout: 10_000 });
}
