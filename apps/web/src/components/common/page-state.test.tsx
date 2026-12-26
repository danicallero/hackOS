import { LOST_MAP_VARIANT } from "@hackos/shared/mascot-art";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { PageState } from "./page-state";

const mocks = vi.hoisted(() => ({ pathname: "/queue/queues/9", visible: true }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => mocks.visible }));
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ status: "authenticated" }) }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: { name: string }) => (values ? `${key} ${values.name}` : key),
  }),
}));

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  Object.assign(mocks, { pathname: "/queue/queues/9", visible: true });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});
const render = (node: React.ReactNode) => act(() => root.render(node));
const link = () => container.querySelector("a");

describe("PageState way back (H55)", () => {
  it("goes to the destination above the route without being told", () => {
    render(<PageState title="gone" />);
    expect(link()?.getAttribute("href")).toBe("/queue");
    expect(container.querySelector("h1")?.textContent).toBe("gone");
  });

  it("goes home when the person cannot open anything above", () => {
    mocks.visible = false;
    render(<PageState title="gone" />);
    expect(link()?.getAttribute("href")).toBe("/event");
    expect(link()?.textContent).toBe("backToHome");
  });

  it("keeps a pinned drawing instead of taking turns", () => {
    for (let appearance = 0; appearance < 3; appearance++) {
      render(<PageState key={appearance} title="lost" art="lost" artVariant={LOST_MAP_VARIANT} />);
      expect(container.querySelector("path[stroke-dasharray]")).not.toBeNull();
    }
  });

  it("offers Retry only when given one that can help (R038)", () => {
    const retry = vi.fn();
    render(<PageState title="failed" />);
    expect(container.querySelector("button")).toBeNull();
    render(<PageState title="failed" error={new Error()} onRetry={retry} />);
    act(() => container.querySelector("button")?.click());
    expect(retry).toHaveBeenCalledOnce();
    render(<PageState title="failed" error={new ApiError(403, "forbidden", "")} onRetry={retry} />);
    expect(container.querySelector("button")).toBeNull();
  });
});
