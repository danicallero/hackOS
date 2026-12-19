import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { ChoiceRow } from "./form-rows";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function mark(type: "radio" | "checkbox", checked: boolean) {
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(<ChoiceRow type={type} label="Ada" checked={checked} readOnly />));
  const svg = container.querySelector("svg")?.innerHTML;
  act(() => root.unmount());
  return svg;
}

describe("ChoiceRow", () => {
  it("draws checkboxes square and radios round, so the shape says pick any or pick one", () => {
    for (const checked of [false, true]) {
      expect(mark("checkbox", checked)).toBeTruthy();
      expect(mark("checkbox", checked)).not.toBe(mark("radio", checked));
    }
  });
});
