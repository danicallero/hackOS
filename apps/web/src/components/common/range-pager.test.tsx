import { getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RangePager } from "./range-pager";

vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: Record<string, number>) =>
      key === "rangeOfTotal"
        ? `${values?.start}-${values?.end}/${values?.total}`
        : [key, ...Object.values(values ?? {})].join(" "),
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

const field = () => getByRole(host, "textbox") as HTMLInputElement;
const type = (keys: string) =>
  act(async () => {
    await userEvent.click(field());
    await userEvent.keyboard(keys);
  });

it("says the page and goes to a typed one, with the next number replacing it (H72)", async () => {
  show(25, 2339);
  expect(field().getAttribute("aria-label")).toBe("pageOfTotal 2 94");
  expect(field().value).toBe("2");
  expect(field().inputMode).toBe("numeric");
  await type("30{Enter}");
  expect(onOffsetChange).toHaveBeenLastCalledWith(725);
  show(725, 2339);
  expect(field().value).toBe("30");
  await act(() => userEvent.keyboard("4{Enter}"));
  expect(onOffsetChange).toHaveBeenLastCalledWith(75);
});

it("clamps a page out of range and ignores what is not a number (H72)", async () => {
  show(25);
  await type("900{Enter}");
  expect(onOffsetChange).toHaveBeenLastCalledWith(50);
  await act(() => userEvent.keyboard("0{Enter}"));
  expect(onOffsetChange).toHaveBeenLastCalledWith(0);
  onOffsetChange.mockReset();
  await act(() => userEvent.keyboard("abc{Enter}"));
  expect(onOffsetChange).not.toHaveBeenCalled();
  expect(field().value).toBe("2");
});

it("restores the page on Escape and goes on leaving the field (H72)", async () => {
  show(0);
  await type("3{Escape}");
  expect(field().value).toBe("1");
  await act(() => userEvent.tab());
  expect(onOffsetChange).not.toHaveBeenCalled();
  await type("3");
  await act(() => userEvent.tab());
  expect(onOffsetChange).toHaveBeenLastCalledWith(50);
});
