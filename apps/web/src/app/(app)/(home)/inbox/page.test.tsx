import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ search: "", unread: 0 }));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("next/navigation", () => ({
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
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const toggle = () => container.querySelector<HTMLButtonElement>("button[aria-pressed]");
const shownFilter = () => container.querySelector("[data-messages]")?.getAttribute("data-messages");

describe("Inbox (H50, H51)", () => {
  it("is one list with an unread filter, never a second view row", async () => {
    mocks.unread = 3;
    const replace = vi.spyOn(window.history, "replaceState");
    await act(async () => root.render(<InboxPage />));
    expect(container.querySelector('nav, [role="tablist"]')).toBeNull();
    expect(toggle()?.textContent).toBe("inboxUnreadOnly3");
    expect(toggle()?.getAttribute("aria-pressed")).toBe("false");
    expect(shownFilter()).toBe("all");
    await act(async () => toggle()?.click());
    expect(replace).toHaveBeenCalledWith(null, "", "/inbox?view=unread");
  });

  it("shows only unread messages when the address asks for them, and toggles back", async () => {
    mocks.search = "view=unread";
    const replace = vi.spyOn(window.history, "replaceState");
    await act(async () => root.render(<InboxPage />));
    expect(toggle()?.getAttribute("aria-pressed")).toBe("true");
    expect(shownFilter()).toBe("unread");
    await act(async () => toggle()?.click());
    expect(replace).toHaveBeenCalledWith(null, "", "/inbox");
  });

  it("keeps notification settings behind the gear, not in a view or a switch", async () => {
    await act(async () => root.render(<InboxPage />));
    const gear = container.querySelector('a[aria-label="notificationSettings"]');
    expect(gear?.getAttribute("href")).toBe("/inbox/preferences");
    expect(container.querySelector('[role="switch"]')).toBeNull();
  });
});
