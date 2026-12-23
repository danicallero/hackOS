import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { Checkbox } from "./checkbox";
import { OptionBox } from "./option-row";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

afterEach(() => document.body.replaceChildren());

const mark = /(?:^|[\s:])rounded-mark(?:\s|$)/;

it("draws every checkbox with the same corner (H72)", () => {
  const container = document.createElement("div");
  document.body.append(container);
  act(() =>
    createRoot(container).render(
      <>
        <Checkbox aria-label="a" />
        <OptionBox checked />
      </>,
    ),
  );
  expect(container.querySelector("[data-slot=checkbox]")?.className).toMatch(
    /before:rounded-mark(?:\s|$)/,
  );
  expect(container.querySelector("[data-slot=option-box]")?.className).toMatch(mark);

  const filterMenu = readFileSync(resolve("src/components/common/filter-menu.tsx"), "utf8");
  const boxes = [...filterMenu.matchAll(/"([^"]*\bsize-4\b[^"]*\bborder\b[^"]*)"/g)];
  expect(boxes.length).toBeGreaterThan(0);
  for (const [, box] of boxes) expect(box).toMatch(mark);
});
