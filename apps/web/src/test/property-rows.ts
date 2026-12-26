import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, vi } from "vitest";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

/** Drives a `PropertyList` the way a person does: open a row by its label, then pick or write. */
export function setupPropertyRows() {
  const dom = setupReactRoot();
  beforeEach(() => stubRadixPointerMethods());
  afterEach(() => vi.clearAllMocks());

  const user = userEvent.setup();
  const row = (label: string) =>
    [...dom.container.querySelectorAll("button")].find((button) =>
      button.getAttribute("aria-label")?.startsWith(`${label}: `),
    );
  const labels = () => [...dom.container.querySelectorAll("dt")].map((dt) => dt.textContent);
  const open = (label: string) => act(async () => user.click(row(label)!));
  async function pick(label: string, option: string) {
    await open(label);
    await act(async () =>
      user.click(
        [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
          (item) => item.textContent === option,
        )!,
      ),
    );
  }
  async function write(label: string, value: string) {
    await open(label);
    // A changed draft stays open with its error, so the last editor is the one just opened.
    const field = [...dom.container.querySelectorAll<HTMLInputElement>("form input")].at(-1)!;
    await act(async () => {
      await user.clear(field);
      if (value) await user.type(field, value);
      await user.keyboard("{Enter}");
    });
  }

  return { dom, user, row, labels, open, pick, write };
}
