import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { ContextualError } from "@/components/common/contextual-error";
import { FieldRow } from "@/components/common/form-rows";
import { Alert } from "./alert";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Progress } from "./progress";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function render(node: React.ReactNode) {
  const container = document.createElement("div");
  document.body.append(container);
  act(() => createRoot(container).render(node));
  return container;
}

describe("primitives (H72, H55)", () => {
  it("announces failures assertively and notes politely", () => {
    const view = render(
      <>
        <Alert variant="destructive">a</Alert>
        <Alert variant="warning">b</Alert>
        <Alert>c</Alert>
        <Alert variant="success">d</Alert>
      </>,
    );
    expect([...view.querySelectorAll("[data-slot=alert]")].map((el) => el.getAttribute("role"))).toEqual([
      "alert",
      "alert",
      "status",
      "status",
    ]);
  });

  it("scales a determinate Progress by max and leaves it indeterminate without a value", () => {
    const view = render(
      <>
        <Progress value={5} max={10} />
        <Progress />
      </>,
    );
    const [bar, loose] = view.querySelectorAll<HTMLElement>("[data-slot=progress-indicator]");
    expect(bar.style.transform).toBe("translateX(-50%)");
    expect(loose.style.transform).toBe("");
  });

  it("marks the mixed checkbox state", () => {
    const view = render(<Checkbox checked="indeterminate" aria-label="all" />);
    expect(view.querySelector("[data-state=indeterminate]")).not.toBeNull();
  });

  it("wires a row's hint and error to its control", () => {
    const view = render(
      <FieldRow id="name" label="Name" hint="Shown publicly" error="Required">
        <Input id="name" />
      </FieldRow>,
    );
    const input = view.querySelector("input");
    expect(input?.getAttribute("aria-describedby")).toBe("name-hint name-error");
    expect(input?.getAttribute("aria-invalid")).toBe("true");
  });

  it("keeps Retry from firing twice while retrying", () => {
    const view = render(<ContextualError message="x" error={new Error()} onRetry={() => {}} retrying />);
    expect(view.querySelector("button")?.disabled).toBe(true);
  });
});
