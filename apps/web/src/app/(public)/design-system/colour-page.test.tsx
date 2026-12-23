import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { ColourPage } from "./colour-page";
import { contrastOf } from "./contrast";
import { COLOUR_USES, colourGroups, readTheme } from "./theme-colours";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

const read = (file: string) => readFileSync(resolve(process.cwd(), "src", file), "utf8");

describe("colour page (H72)", () => {
  const dom = setupReactRoot();
  let sheet: HTMLStyleElement;
  const show = (css: string) => {
    sheet.textContent = css;
    act(() => dom.root.render(<ColourPage />));
    return [...dom.container.querySelectorAll("li[id]")].map((row) => `--${row.id}`);
  };
  beforeEach(() => {
    sheet = document.head.appendChild(document.createElement("style"));
  });
  afterEach(() => sheet.remove());

  it("lists every colour the web can use, straight from theme.css", () => {
    const shown = show(read("styles/theme.css"));
    const usable = [
      ...read("app/globals.css").matchAll(/^\s*--color-[\w-]+: var\((--[\w-]+)\);/gm),
    ].map((match) => match[1]);
    expect(usable.length).toBeGreaterThan(20);
    expect(usable.filter((name) => !shown.includes(name))).toEqual([]);
    expect(shown).not.toContain("--motion-fast");
  });

  it("says what every colour is for", () => {
    sheet.textContent = read("styles/theme.css");
    const silent = colourGroups(readTheme(document.styleSheets)).flatMap((group) =>
      group.use ? [] : group.tokens.map(({ name }) => name).filter((name) => !COLOUR_USES[name]),
    );
    expect(silent).toEqual([]);
  });

  it("measures contrast as WCAG does", () => {
    expect(contrastOf("#000000, #ffffff")).toBeCloseTo(21, 5);
    expect(contrastOf("#ffffff, #767676")).toBeCloseTo(4.54, 2);
    expect(contrastOf("#ffffff, ")).toBe(1);
  });

  it("shows a new token with no other edit, and the token it comes from", () => {
    const shown = show(
      ":root, .light, .dark { --brand-ink: #030846; --sparkle: var(--brand-ink); --gap: 1rem; } .dark { --sparkle: #fff; }",
    );
    expect(shown).toEqual(["--brand-ink", "--sparkle"]);
    expect(dom.container.querySelector("#sparkle a")?.getAttribute("href")).toBe("#brand-ink");
  });
});
