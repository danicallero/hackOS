import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { vi } from "vitest";
import { resetServerStateForTests } from "@/lib/server-state";

const t = (key: string, values?: Record<string, string | number>) =>
  values ? Object.entries(values).reduce((s, [k, v]) => s.replace(`{${k}}`, String(v)), key) : key;

export const useLocale = () => ({ t });

class StubResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

/** One mounted section per test: call `mount` before each and `unmount` after. */
export function sectionHarness(element: (onDirtyChange: (dirty: boolean) => void) => ReactNode) {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    ResizeObserver: StubResizeObserver,
  });
  let root: Root;
  const harness = {
    container: document.createElement("div"),
    onDirtyChange: vi.fn<(dirty: boolean) => void>(),
    mount() {
      resetServerStateForTests();
      harness.container = document.createElement("div");
      harness.onDirtyChange = vi.fn<(dirty: boolean) => void>();
      document.body.append(harness.container);
      root = createRoot(harness.container);
    },
    unmount() {
      act(() => root.unmount());
      harness.container.remove();
    },
    async remount() {
      act(() => root.unmount());
      root = createRoot(harness.container);
      await harness.render();
    },
    async render() {
      await act(async () => {
        root.render(element(harness.onDirtyChange));
      });
    },
    button(label: string): HTMLButtonElement {
      const match = [...harness.container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label,
      );
      if (!match) throw new Error(`no button "${label}"`);
      return match;
    },
  };
  return harness;
}
