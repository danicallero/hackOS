import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TemplateFieldControl } from "./template-field-control";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "en", t: (key: string) => key }),
  pickText: (text: { en: string }) => text.en,
}));

const label = (en: string) => ({ en, es: en, gl: en });

describe("a choice of an application form (H12)", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const trigger = (required: boolean, value: string | undefined) => {
    act(() =>
      root.render(
        <TemplateFieldControl
          field={{
            key: "gender",
            label: label("Gender"),
            kind: "select",
            required,
            options: [{ value: "woman", label: label("Woman") }],
          }}
          value={value}
          onChange={() => undefined}
          onBlur={() => undefined}
          lang="en"
        />,
      ),
    );
    return container.querySelector('[role="combobox"]')?.textContent;
  };

  it.each([true, false])("asks to select while it is empty (required: %s)", (required) => {
    expect(trigger(required, undefined)).toBe("selectPlaceholder");
    expect(trigger(required, "")).toBe("selectPlaceholder");
  });

  it("shows the chosen option", () => {
    expect(trigger(true, "woman")).toBe("Woman");
  });
});
