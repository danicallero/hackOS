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
  markUnread: vi.fn(),
  remove: vi.fn(),
  isSponsorRep: false,
  capabilities: [] as string[],
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/i18n", () => {
  const locale = { language: "en", t: (key: string) => key };
  return { useLocale: () => locale };
});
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
  notificationsApi: {
    markInboxRead: inbox.markRead,
    markInboxUnread: inbox.markUnread,
    deleteInbox: inbox.remove,
    getPreferences: async () => ({
      ...{ channels: ["in_app", "email", "push"], mandatoryCategories: ["queue"] },
      ...{ emailOptInCategories: [], hasPushDevice: true, overrides: [] },
    }),
  },
}));

vi.mock("@/lib/logistics", () => ({
  logisticsApi: { publicSchedule: async () => ({ items: [] }) },
}));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => inbox.capabilities.includes(capability),
  useMe: () => ({ isSponsorRep: inbox.isSponsorRep }),
}));

import { MessagesTab, PreferencesTab } from "./inbox-tabs";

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

  const actions = async (user: ReturnType<typeof userEvent.setup>, choice: string) => {
    const [trigger] = container.querySelectorAll<HTMLButtonElement>('[aria-haspopup="menu"]');
    await act(async () => user.click(trigger as HTMLButtonElement));
    const item = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) =>
      el.textContent?.includes(choice),
    );
    await act(async () => user.click(item as HTMLElement));
  };

  it("opens what a message is about in one press, marked as read", async () => {
    inbox.items = [
      {
        ...message(1, "Somebody needs help"),
        category: "helpdesk",
        payload: { subject: "Somebody needs help", body: "At A2.1", requestId: 9, kind: "created" },
      },
    ];
    await render(true);
    const link = container.querySelector("a") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/help-desk/requests/9");
    expect(link.textContent).toContain("At A2.1");
    expect(container.querySelector("[aria-expanded]:not([aria-haspopup])")).toBeNull();
    link.addEventListener("click", (event) => event.preventDefault());
    await act(async () => userEvent.setup().click(link));
    expect(inbox.markRead).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("reads an announcement in place, with nothing but its text (H50)", async () => {
    const user = userEvent.setup();
    const sent = message(1, "Kickoff moved");
    inbox.items = [
      { ...sent, payload: { ...sent.payload, body: "To the hall.", etaMinutes: 8, kind: "news" } },
    ];
    await render(true);
    expect(container.querySelector("a")).toBeNull();
    await act(async () => user.click(button("Kickoff moved")));
    expect(container.querySelector("#message-1")?.textContent).toBe("To the hall.");
  });

  it("marks a message unread again (H51)", async () => {
    const user = userEvent.setup();
    inbox.items = [{ ...message(1, "Kickoff moved"), read_at: "2026-12-01T11:00:00.000Z" }];
    await render(false);
    await actions(user, "markUnread");
    expect(inbox.markUnread).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("opens the delivery that a notice of campaigns is about (#1420)", async () => {
    const payload = { subject: "Not published", campaignId: 3, deliveryId: 8 };
    inbox.items = [{ ...message(1, "Not published"), category: "campaigns", payload }];
    await render(true);
    expect(container.querySelector("a")?.getAttribute("href")).toBe("/campaigns/3/deliveries/8");
  });

  it("offers the notices of campaigns only to whoever sends them or approves a post (H51, #2207)", async () => {
    await act(async () => root.render(<PreferencesTab />));
    expect(container.textContent).toContain("helpDeskTitle");
    expect(container.textContent).not.toContain("campaigns");
    inbox.capabilities = ["campaigns:send"];
    await act(async () => root.render(<PreferencesTab key="sender" />));
    expect(container.textContent).toContain("campaigns");
    inbox.capabilities = [];
    inbox.isSponsorRep = true;
    await act(async () => root.render(<PreferencesTab key="representative" />));
    expect(container.textContent).toContain("campaigns");
    inbox.isSponsorRep = false;
  });

  it("removes a deleted message at once", async () => {
    const user = userEvent.setup();
    await render(true);
    await actions(user, "toastDeleteMessage");
    expect(inbox.remove).not.toHaveBeenCalled();
    await act(async () => user.click(button("deleteAction")));
    expect(inbox.remove).toHaveBeenCalledExactlyOnceWith(1);
    expect(subjects()).toEqual(["Lunch is ready"]);
  });
});
