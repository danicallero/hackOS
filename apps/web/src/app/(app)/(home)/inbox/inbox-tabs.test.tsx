import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const inbox = vi.hoisted(() => ({
  items: [] as unknown[],
  refetch: vi.fn(),
  markRead: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/use-unread-count", () => ({ notifyNotificationsRead: vi.fn() }));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: () => ({
    data: { items: inbox.items, total: inbox.items.length },
    loading: false,
    error: null,
    refetch: inbox.refetch,
  }),
}));
vi.mock("@/lib/notifications", () => ({
  STATIC_CATEGORIES: [],
  notificationsApi: { markInboxRead: inbox.markRead, deleteInbox: inbox.remove },
}));

import { MessagesTab } from "./inbox-tabs";

const message = (id: number, subject: string) => ({
  id,
  category: "announcements",
  payload: { subject },
  read_at: null,
  created_at: "2026-12-01T10:00:00.000Z",
});

describe("Unread inbox (H50)", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    inbox.items = [message(1, "Kickoff moved"), message(2, "Lunch is ready")];
    inbox.markRead.mockImplementation(async () => {
      inbox.items = [message(2, "Lunch is ready")];
    });
    inbox.remove.mockImplementation(async () => {
      inbox.items = [message(2, "Lunch is ready")];
    });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  const button = (text: string) =>
    [...document.body.querySelectorAll("button")].find((b) =>
      b.textContent?.includes(text),
    ) as HTMLButtonElement;
  const subjects = () => [...container.querySelectorAll("h2")].map((h) => h.textContent);
  const render = (unreadOnly: boolean) =>
    act(async () => root.render(<MessagesTab unreadOnly={unreadOnly} />));

  it("keeps the message being read in its place until the filter changes", async () => {
    const user = userEvent.setup();
    await render(true);
    await act(async () => user.click(button("Kickoff moved")));
    await render(true);
    expect(inbox.markRead).toHaveBeenCalledWith(1);
    expect(subjects()).toEqual(["Kickoff moved", "Lunch is ready"]);
    // Read, but still open in front of the person, after closing it too.
    await act(async () => user.click(button("Kickoff moved")));
    expect(subjects()).toEqual(["Kickoff moved", "Lunch is ready"]);
    await render(false);
    expect(subjects()).toEqual(["Lunch is ready"]);
  });

  it("opens a message without its internal identifiers (H50)", async () => {
    const user = userEvent.setup();
    const sent = message(1, "Kickoff moved");
    inbox.items = [
      { ...sent, payload: { ...sent.payload, actorId: 57, challengeId: 58, place: "Hall" } },
    ];
    await render(true);
    await act(async () => user.click(button("Kickoff moved")));
    expect(container.textContent).toContain("Hall");
    expect(container.textContent).not.toMatch(/57|58/);
  });

  it("removes a deleted message at once", async () => {
    const user = userEvent.setup();
    await render(true);
    await act(async () => user.click(button("Kickoff moved")));
    await act(async () => user.click(button("toastDeleteMessage")));
    expect(inbox.remove).not.toHaveBeenCalled();
    await act(async () => user.click(button("deleteAction")));
    expect(inbox.remove).toHaveBeenCalledExactlyOnceWith(1);
    expect(subjects()).toEqual(["Lunch is ready"]);
  });
});
