import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RadioGroup, RadioOption } from "./radio-group";

function Harness() {
  const [value, setValue] = useState<number | null>(1);
  return (
    <RadioGroup label="Keep" value={value} onValueChange={setValue} variant="card">
      <RadioOption value={1} label="First" description="Kept" />
      <RadioOption value={2} label="Second" />
      <RadioOption value={3} label="Third" disabled />
    </RadioGroup>
  );
}

describe("RadioGroup", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() => root.render(<Harness />));
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const radios = () => [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

  it("is a named group of native radios that moves the answer", () => {
    expect(container.querySelector("fieldset legend")?.textContent).toBe("Keep");
    expect(radios().map((radio) => radio.checked)).toEqual([true, false, false]);
    act(() => radios()[1].click());
    expect(radios().map((radio) => radio.checked)).toEqual([false, true, false]);
  });

  it("shares one name and disables an unavailable option", () => {
    expect(new Set(radios().map((radio) => radio.name)).size).toBe(1);
    expect(radios()[2].disabled).toBe(true);
    act(() => radios()[2].click());
    expect(radios()[2].checked).toBe(false);
  });
});
