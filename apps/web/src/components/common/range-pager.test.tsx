import { getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RangePager } from "./range-pager";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: Record<string, number>) =>
      values ? `${values.start}-${values.end}/${values.total}` : key,
  }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;
const onOffsetChange = vi.fn();
const show = (offset: number, total = 60) =>
  act(() =>
    root.render(
      <RangePager offset={offset} pageSize={25} total={total} onOffsetChange={onOffsetChange} />,
    ),
  );
const button = (name: string) => getByRole(host, "button", { name }) as HTMLButtonElement;

beforeEach(() => {
  onOffsetChange.mockReset();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it("announces the range and moves one page, stopping at both ends (H72)", () => {
  show(0);
  expect(getByRole(host, "navigation", { name: "tablePagination" })).toBeTruthy();
  expect(getByRole(host, "status").textContent).toBe("1-25/60");
  expect(button("previous").getAttribute("aria-disabled")).toBe("true");
  act(() => button("next").click());
  expect(onOffsetChange).toHaveBeenLastCalledWith(25);

  show(50);
  expect(getByRole(host, "status").textContent).toBe("51-60/60");
  expect(button("next").getAttribute("aria-disabled")).toBe("true");
  act(() => button("previous").click());
  expect(onOffsetChange).toHaveBeenLastCalledWith(25);
});

it("shows nothing when the list fits one page", () => {
  show(0, 25);
  expect(queryByRole(host, "navigation")).toBeNull();
});
