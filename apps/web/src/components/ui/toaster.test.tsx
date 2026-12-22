import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { toast } from "@/lib/toast";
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
