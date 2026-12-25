import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PromotionalMailSection } from "./promotional-mail-section";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("reports the choice and names what it does not change (H51)", async () => {
  const onChange = vi.fn();
  await act(async () =>
    root.render(<PromotionalMailSection enabled={false} disabled={false} onChange={onChange} />),
  );
  const control = container.querySelector('[role="switch"]') as HTMLElement;
  expect(control.getAttribute("aria-checked")).toBe("false");
  const hint = document.getElementById(control.getAttribute("aria-describedby") ?? "");
  expect(hint?.textContent).toBe("promotionalMailHint");
  await act(async () => userEvent.click(control));
  expect(onChange).toHaveBeenCalledWith(true);
});
