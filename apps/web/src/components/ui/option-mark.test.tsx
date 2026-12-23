import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import { Checkbox } from "./checkbox";
import { OptionBox } from "./option-row";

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
});
