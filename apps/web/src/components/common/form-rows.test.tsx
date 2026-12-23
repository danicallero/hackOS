import { getByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { ChoiceRow, SwitchRow } from "./form-rows";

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

describe("SwitchRow", () => {
  it.each([true, false])("names and describes its switch without an id (plain: %s)", (plain) => {
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        <SwitchRow
          plain={plain}
          label="Publish"
          hint="Anyone can see it"
          aside={<span>Required</span>}
          checked={false}
          onCheckedChange={() => {}}
        />,
      ),
    );
    expect(
      getByRole(container, "switch", { name: "Publish", description: "Anyone can see it" }),
    ).toBeTruthy();
    act(() => root.unmount());
    container.remove();
  });
});

describe("ChoiceRow", () => {
  it("draws checkboxes square and radios round, so the shape says pick any or pick one", () => {
    for (const checked of [false, true]) {
      expect(mark("checkbox", checked)).toBeTruthy();
      expect(mark("checkbox", checked)).not.toBe(mark("radio", checked));
    }
  });
});
