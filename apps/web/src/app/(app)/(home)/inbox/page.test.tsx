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

const views = () =>
  [...container.querySelectorAll("nav a")].map((link) => [
    link.textContent,
    link.getAttribute("href"),
    link.getAttribute("aria-current"),
  ]);

describe("Inbox (H50, H51)", () => {
  it("lists everything by default, with Unread as a sibling view carrying its count", async () => {
    mocks.unread = 3;
    await act(async () => root.render(<InboxPage />));
    expect(views()).toEqual([
      ["inboxViewAll", "/inbox", "page"],
      ["inboxViewUnread3", "/inbox?view=unread", null],
    ]);
    expect(container.querySelector("[data-messages]")?.getAttribute("data-messages")).toBe("all");
  });

  it("shows only unread messages on the Unread view", async () => {
    mocks.search = "view=unread";
    await act(async () => root.render(<InboxPage />));
    expect(views().map(([, , current]) => current)).toEqual([null, "page"]);
    expect(container.querySelector("[data-messages]")?.getAttribute("data-messages")).toBe(
      "unread",
    );
  });

  it("keeps notification settings behind the gear, not in a view or a switch", async () => {
    await act(async () => root.render(<InboxPage />));
    const gear = container.querySelector('a[aria-label="notificationSettings"]');
    expect(gear?.getAttribute("href")).toBe("/inbox/preferences");
    expect(container.querySelector('[role="switch"]')).toBeNull();
  });
});
