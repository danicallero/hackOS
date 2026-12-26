import { getByLabelText } from "@testing-library/dom";
import { act } from "react";
import { describe, expect, it } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { Field } from "./ui";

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

    expect(getByLabelText(dom.container, "Badge").id).toBe("badge");
    expect(getByLabelText(dom.container, "Direction").id).toBe("direction");
  });
});
