import { CheckIcon } from "@phosphor-icons/react/dist/csr/Check";
import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { RadioGroup, RadioOption } from "./radio-group";

// jsdom lacks it; user-event finds the rest of a radio group with it.
globalThis.CSS ??= { escape: (value: string) => value } as typeof CSS;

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

function Cards() {
  const [value, setValue] = useState<string | null>(null);
  return (
    <>
      <RadioGroup label="Join?" value={value} onValueChange={setValue} variant="card" size="lg">
        {["Yes", "Never", "Later"].map((answer) => (
          <RadioOption
            key={answer}
            value={answer}
            icon={CheckIcon}
            label={answer}
            description={`Body of ${answer}`}
            disabled={answer === "Never"}
          />
        ))}
      </RadioGroup>
      <button type="button">Continue</button>
    </>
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

  it("names each option by its label and describes it with the consequence", () => {
    const first = getByRole(container, "radio", { name: "First", description: "Kept" });
    expect(first).toBe(radios()[0]);
  });

  it("is one Tab stop whose arrow keys move the answer past disabled cards", async () => {
    act(() => root.render(<Cards />));
    const user = userEvent.setup();
    const radio = (name: string) => getByRole<HTMLInputElement>(container, "radio", { name });
    const press = (key: string) => act(async () => user.keyboard(`{${key}}`));

    act(() => radio("Yes").focus());
    await press("ArrowDown");
    expect(document.activeElement).toBe(radio("Later"));
    expect(radio("Later").checked).toBe(true);
    await press("ArrowRight");
    expect(radio("Yes").checked).toBe(true);

    await act(async () => user.tab());
    expect(document.activeElement?.textContent).toBe("Continue");
  });
});
