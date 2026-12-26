import { getByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { showErrorToast, toast } from "@/lib/toast";
import { Dialog, DialogContent, DialogTitle } from "./dialog";
import { Toaster } from "./sileo";

vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = { t: (key: string) => key, language: "en" };
  return { ...(await importOriginal<typeof import("@/lib/i18n")>()), useLocale: () => locale };
});

let host: HTMLDivElement;
let root: Root;
const closeButtons = () => host.querySelectorAll<HTMLElement>("[data-hackos-toast-close]");

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  await act(async () => root.render(<Toaster position="top-right" />));
});

afterEach(async () => {
  await act(async () => {
    toast.clear();
    root.unmount();
  });
  host.remove();
  vi.unstubAllGlobals();
});

it("tells the caller when the × closes a toast, and lets the same error show again", async () => {
  const onClose = vi.fn();
  await act(async () => void toast.error("Could not save", { onClose }));
  await vi.waitFor(() => expect(closeButtons()).toHaveLength(1));
  await act(async () => closeButtons()[0]?.click());
  expect(onClose).toHaveBeenCalledTimes(1);

  await act(async () => void toast.error("Could not save"));
  expect(host.querySelectorAll('[data-sileo-toast]:not([data-exiting="true"])')).toHaveLength(1);
});

it("tells the caller when a toast times out", async () => {
  const onClose = vi.fn();
  await act(async () => void toast.success("Saved", { duration: 50, onClose }));
  await vi.waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
});

const undoKey = (target: EventTarget = document.body) =>
  act(async () => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "z",
        ctrlKey: true,
        bubbles: true,
        cancelable: true,
        composed: true,
      }),
    );
  });

it("runs Undo with the shortcut, and not while the person types", async () => {
  const undo = vi.fn();
  await act(async () => void toast.success("Moved", { undo }));
  await vi.waitFor(() => expect(getByRole(host, "button", { name: "Deshacer" })).toBeTruthy());
  const field = host.appendChild(document.createElement("input"));
  await undoKey(field);
  expect(undo).not.toHaveBeenCalled();
  await undoKey();
  await undoKey();
  expect(undo).toHaveBeenCalledTimes(1);
});

it("runs Undo with a dialog open", async () => {
  const undo = vi.fn();
  await act(async () =>
    root.render(
      <>
        <Toaster position="top-right" />
        <Dialog open>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle>Rename</DialogTitle>
            <button type="button">Inside</button>
          </DialogContent>
        </Dialog>
      </>,
    ),
  );
  await act(async () => void toast.success("Moved", { undo }));
  const inside = [...document.querySelectorAll("button")].find(
    (node) => node.textContent === "Inside",
  );
  await undoKey(inside);
  expect(undo).toHaveBeenCalledTimes(1);
});

const shownToasts = () =>
  host.querySelectorAll<HTMLElement>('[data-sileo-toast]:not([data-exiting="true"])');

it("retries inside the same toast, from the error to its result", async () => {
  const outcomes = [new ApiError(503, "UNAVAILABLE", ""), null];
  const settle: (() => void)[] = [];
  const run = vi.fn(
    () =>
      new Promise<void>((resolve, reject) => {
        const outcome = outcomes.shift();
        settle.push(() => (outcome ? reject(outcome) : resolve()));
      }),
  );
  await act(
    async () =>
      void showErrorToast(new ApiError(503, "UNAVAILABLE", ""), "Could not load reviews", {
        retry: { run, loading: "Loading reviews", success: "Reviews loaded" },
      }),
  );
  const retry = () => shownToasts()[0]?.querySelector<HTMLElement>("[data-sileo-button]");
  for (const expected of ["Could not load reviews", "Reviews loaded"]) {
    await vi.waitFor(() => expect(retry()).toBeTruthy());
    await act(async () => retry()?.click());
    expect(shownToasts()).toHaveLength(1);
    await vi.waitFor(() => expect(shownToasts()[0]?.textContent).toContain("Loading reviews"));
    await act(async () => settle.shift()?.());
    await vi.waitFor(() => expect(shownToasts()[0]?.textContent).toContain(expected));
    expect(shownToasts()).toHaveLength(1);
  }
  expect(run).toHaveBeenCalledTimes(2);
});

it("offers no Retry for a failure that would only repeat (R038)", async () => {
  await act(
    async () =>
      void showErrorToast(new ApiError(403, "FORBIDDEN", ""), "Could not load reviews", {
        retry: { run: async () => {}, loading: "Loading", success: "Loaded" },
      }),
  );
  await vi.waitFor(() => expect(shownToasts()).toHaveLength(1));
  expect(host.querySelector("[data-sileo-button]")).toBeNull();
});
