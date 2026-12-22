import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { RowList } from "./page-section";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

it("keeps a row's state when a row appears above it", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (first: boolean) =>
    act(() =>
      root.render(
        <RowList>
          {first && <span>first</span>}
          <input />
        </RowList>,
      ),
    );
  render(false);
  const input = host.querySelector("input");
  render(true);
  expect(host.querySelector("input")).toBe(input);
  act(() => root.unmount());
});
