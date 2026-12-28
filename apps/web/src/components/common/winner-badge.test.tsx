import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { WINNER_MEDAL } from "@hackos/shared/winner-medal";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { WinnerBadge } from "./winner-badge";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, vars: { challenge: string }) => `${key}(${vars.challenge})`,
  }),
}));

const dom = setupReactRoot();

it("says who won and what, in one gold for every prize (H60)", () => {
  act(() => dom.root.render(<WinnerBadge challenge="Best hack" />));
  expect(dom.container.textContent).toBe("projectWinnerOf(Best hack)");
  expect(dom.container.querySelector("svg path")?.getAttribute("d")).toBe(WINNER_MEDAL.edge);
});

it("wears the gold of the mobile app, by theme (H60)", () => {
  const web = readFileSync(resolve(process.cwd(), "src/styles/theme.css"), "utf8");
  const mobile = readFileSync(resolve(process.cwd(), "../mobile/theme/colors.ts"), "utf8");
  const pair = (name: string) =>
    new RegExp(`\\b${name}: \\{\\s*ios: \\(\\) => iosDynamic\\("(#\\w+)", "(#\\w+)"\\)`)
      .exec(mobile)
      ?.slice(1);
  const token = (name: string) =>
    [...web.matchAll(new RegExp(` --${name}: (#\\w+);`, "g"))].map((match) => match[1]);
  expect(token("gold-surface")).toEqual(pair("goldSurface"));
  expect(token("on-gold-surface")).toEqual(pair("onGoldSurface"));
});

it("shows a place only to the people who choose the winners (H46, H60)", () => {
  const src = resolve(process.cwd(), "src");
  const placed = readdirSync(src, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) => /"rankLabel"|\bwinner\.rank\b/.test(readFileSync(join(src, file), "utf8")))
    .map((file) => relative(src, join(src, file)))
    .sort();
  expect(placed).toEqual([
    "app/(app)/challenges/[id]/challenge-cards.tsx",
    "app/(public)/design-system/docs-status.tsx", // What not to do.
  ]);
});
