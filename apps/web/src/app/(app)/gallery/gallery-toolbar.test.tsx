// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GalleryToolbar } from "./gallery-toolbar";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }) as never;
  vi.useFakeTimers();
  window.history.replaceState(null, "", "/gallery");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.useRealTimers();
});

const render = (search = "") =>
  act(() =>
    root.render(
      createElement(GalleryToolbar, {
        search,
        challengeId: "",
        winnersOnly: false,
        challenges: [],
      }),
    ),
  );

const input = () => container.querySelector("input") as HTMLInputElement;

function type(value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("GalleryToolbar (H16)", () => {
  it("applies the search as it is typed, with no Search button", () => {
    render();
    type("robot");
    expect(router.replace).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(300));
    expect(router.replace).toHaveBeenCalledWith("/gallery?search=robot", { scroll: false });
    expect([...container.querySelectorAll("button")].map((b) => b.textContent)).not.toContain(
      "search",
    );
  });

  it("keeps the field focused and follows the URL when it changes underneath", () => {
    render();
    input().focus();
    type("robot");
    act(() => vi.advanceTimersByTime(300));
    render("robot");
    expect(document.activeElement).toBe(input());
    render("");
    expect(input().value).toBe("");
  });
});
