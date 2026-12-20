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

describe("Inbox (H50, H51)", () => {
  it("lists all messages by default", async () => {
    await act(async () => root.render(<InboxPage />));
    expect(container.querySelector("[data-messages]")?.getAttribute("data-messages")).toBe("all");
  });

  it("shows only unread messages on the Unread view", async () => {
    mocks.search = "view=unread";
    await act(async () => root.render(<InboxPage />));
    expect(container.querySelector("[data-messages]")?.getAttribute("data-messages")).toBe(
      "unread",
    );
  });
});
