import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { ChangingNumber } from "./changing-number";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

// H38
it("stays still on the first value and moves on every later one", () => {
  const container = document.createElement("div");
  const root = createRoot(container);
  const show = (value: number) => act(() => root.render(<ChangingNumber value={value} />));
  const figure = () => container.querySelector("span");
  show(3);
  expect(figure()?.className).not.toContain("animate-number-change");
  show(2);
  const second = figure();
  expect(second?.textContent).toBe("2");
  expect(second?.className).toContain("animate-number-change");
  show(3);
  expect(figure()).not.toBe(second);
  expect(figure()?.className).toContain("animate-number-change");
  act(() => root.unmount());
});
