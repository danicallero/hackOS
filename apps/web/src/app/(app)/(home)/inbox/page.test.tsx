import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  search: "",
  unread: 0,
  replace: vi.fn(),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("next/navigation", () => ({
  usePathname: () => "/inbox",
  useRouter: () => ({ replace: mocks.replace }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}));
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));
vi.mock("@/hooks/use-unread-count", () => ({ useUnreadCount: () => mocks.unread }));
vi.mock("./inbox-tabs", () => ({
  MessagesTab: ({ unreadOnly }: { unreadOnly: boolean }) => (
    <p data-messages={unreadOnly ? "unread" : "all"} />
  ),
}));

import InboxPage from "./page";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  mocks.search = "";
  mocks.unread = 0;
  mocks.replace.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("Inbox (H50, H51)", () => {
  it("lists all messages by default with the settings gear", async () => {
    await act(async () => root.render(<InboxPage />));
    expect(container.querySelector("[data-messages]")?.getAttribute("data-messages")).toBe("all");
    expect(container.querySelector('a[href="/inbox/preferences"]')).not.toBeNull();
  });

  it("shows only unread messages on the Unread view and its count", async () => {
    mocks.search = "view=unread";
    mocks.unread = 3;
    await act(async () => root.render(<InboxPage />));
    expect(container.querySelector("[data-messages]")?.getAttribute("data-messages")).toBe(
      "unread",
    );
    expect(container.textContent).toContain("3");
  });

  it("switches to unread via router.replace and ignores same-value clicks", async () => {
    await act(async () => root.render(<InboxPage />));
    const tabs = [...container.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs).toHaveLength(2);
    await act(async () => {
      tabs[0].dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
      tabs[0].click();
    });
    expect(mocks.replace).not.toHaveBeenCalled();
    await act(async () => {
      tabs[1].dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(mocks.replace).toHaveBeenCalledWith("/inbox?view=unread", { scroll: false });
  });
});
