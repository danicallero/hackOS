import { act } from "react";
import { describe, expect, it } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { Field, InlineError } from "./ui";

describe("logistics form primitives", () => {
  const dom = setupReactRoot();

  it("associates controls with their labels", () => {
    act(() => {
      dom.root.render(
        <div>
          <Field id="badge" label="Badge" hint="Use the printed identifier.">
            <input id="badge" />
          </Field>
          <Field id="direction" label="Direction">
            <input id="direction" />
          </Field>
        </div>,
      );
    });

    const label = dom.container.querySelector<HTMLLabelElement>('label[for="badge"]');
    expect(label).not.toBeNull();
    expect(dom.container.querySelector('label[for="direction"]')).not.toBeNull();
  });

  it("announces inline scanner errors and hides the decorative icon", () => {
    act(() => dom.root.render(<InlineError message="The badge could not be read." />));

    const error = dom.container.querySelector('[role="alert"]');
    expect(error?.getAttribute("aria-live")).toBe("assertive");
    expect(error?.getAttribute("aria-atomic")).toBe("true");
    expect(error?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });
});
