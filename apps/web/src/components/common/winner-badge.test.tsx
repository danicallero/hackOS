import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { WinnerBadge } from "./winner-badge";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

const dom = setupReactRoot();

it("says who won and what, in one gold for every prize (H60)", () => {
  act(() => dom.root.render(<WinnerBadge challenge="Best hack" />));
  expect(dom.container.textContent).toBe("projectWinner, Best hack");
  expect(dom.container.querySelector("svg")?.getAttribute("class")).toContain("text-gold");
});

it("wears the gold of the mobile app, by theme (H60)", () => {
  const web = readFileSync(resolve(process.cwd(), "src/styles/theme.css"), "utf8");
  const mobile = readFileSync(resolve(process.cwd(), "../mobile/theme/colors.ts"), "utf8");
  const [, light, dark] =
    /\bgold: \{\s*ios: \(\) => iosDynamic\("(#\w+)", "(#\w+)"\)/.exec(mobile) ?? [];
  expect([...web.matchAll(/--gold: (#\w+);/g)].map((match) => match[1])).toEqual([light, dark]);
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
