import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
const state = vi.hoisted(() => ({
  remove: vi.fn(),
  refetch: vi.fn(),
  forms: [] as Array<Record<string, unknown>>,
  closed: [] as Array<Record<string, unknown>>,
  responses: [
    {
      id: 1,
      application_id: 10,
      application_name: "Hacker",
      status: "draft",
      submitted_at: null,
      can_delete_draft: true,
    },
    {
      id: 2,
      application_id: 11,
      application_name: "Mentor",
      status: "review",
      submitted_at: "2026-11-01",
      can_delete_draft: false,
    },
    {
      id: 3,
      application_id: 12,
      application_name: "Returned",
      status: "draft",
      submitted_at: null,
      can_delete_draft: false,
    },
  ],
}));
vi.mock("@/lib/api", () => ({ api: { delete: state.remove } }));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: (
    _fetcher: unknown,
    _scope: unknown,
    _events: unknown,
    options: { resourceKey: string[] },
  ) => ({
    data:
      options.resourceKey[0] === "me-applications"
        ? { responses: state.responses }
        : { applications: state.forms, closed: state.closed },
    loading: false,
    error: null,
    refetch: state.refetch,
  }),
}));
vi.mock("@/lib/i18n", () => ({
  LOCALE_CODES: { en: "en-US" },
  useLocale: () => ({ language: "en", t: (key: string) => key }),
}));
vi.mock("@/lib/api-error-text", () => ({
  apiErrorText: () => "Deletion failed",
  canRetry: () => true,
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
}));
vi.mock("@/components/common/page-layout", () => ({
  PageLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));
vi.mock("@/components/common/page-header", () => ({
  PageHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

import MyApplicationsPage from "./page";

describe("discard application draft (H12)", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(async () => {
    vi.resetAllMocks();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<MyApplicationsPage />));
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });
  const menus = () => [
    ...container.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="menu"]'),
  ];
  const askToDelete = async () => {
    await act(async () =>
      menus()[0]?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })),
    );
    await act(async () => document.querySelector<HTMLElement>('[role="menuitem"]')?.click());
  };
  const confirm = () =>
    act(async () =>
      [...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button')]
        .find((button) => button.textContent === "deleteApplicationDraft")
        ?.click(),
    );

  it("offers deletion only for never-submitted drafts and requires confirmation", async () => {
    expect(menus()).toHaveLength(1);
    const actionable = container.querySelector('a[href="/my-applications/10"]');
    expect(actionable?.textContent).toContain("dataStatusDraft");
    const returned = container.querySelector('a[href="/my-applications/12"]');
    expect(returned?.textContent).toContain("dataStatusDraft");
    expect(container.querySelector('a[href="/my-applications/11"]')?.textContent).toContain(
      "dataStatusReview",
    );
    expect(container.querySelector('a[href="/my-applications/11"]')).not.toBeNull();
    await askToDelete();
    expect(state.remove).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();
    await confirm();
    expect(state.remove).toHaveBeenCalledWith("/api/applications/10/response");
    expect(state.refetch).toHaveBeenCalledOnce();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });

  it("keeps the draft and dialog on failure and allows retry", async () => {
    state.remove.mockRejectedValueOnce(new Error("offline"));
    await askToDelete();
    await confirm();
    expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain(
      "Deletion failed",
    );
    expect(state.refetch).not.toHaveBeenCalled();
    state.remove.mockResolvedValueOnce(undefined);
    await confirm();
    expect(state.refetch).toHaveBeenCalledOnce();
  });

  it("cancels without deleting", async () => {
    await askToDelete();
    const cancel = [...document.querySelectorAll<HTMLButtonElement>("button")].find(
      (b) => b.textContent === "cancel",
    );
    await act(async () => cancel?.click());
    expect(state.remove).not.toHaveBeenCalled();
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
  });
});

describe("closed applications (H11, H12)", () => {
  it("marks a closed draft and lists closed forms without an apply action", async () => {
    state.responses = [
      {
        id: 4,
        application_id: 30,
        application_name: "Late",
        status: "draft",
        submitted_at: null,
        can_delete_draft: true,
        closed: true,
      } as (typeof state.responses)[number],
    ];
    state.closed = [{ id: 31, name: "Ended", granted_role_name: null, close_at: null }];
    const container = document.createElement("div");
    const root = createRoot(container);
    await act(async () => root.render(<MyApplicationsPage />));
    expect(container.querySelector('a[href="/my-applications/30"]')?.textContent).toContain(
      "applicationClosed",
    );
    const closed = [...container.querySelectorAll("section")].find(
      (section) => section.querySelector("h2")?.textContent === "closedApplications",
    );
    expect(closed?.textContent).toContain("Ended");
    expect(container.querySelector('a[href="/my-applications/31"]')).toBeNull();
    act(() => root.unmount());
  });
});

describe("open forms in waitlist mode (H11)", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(async () => {
    state.forms = [
      { id: 20, name: "Full", granted_role_name: null, close_at: null, waitlist_enabled: true },
      { id: 21, name: "Open", granted_role_name: null, close_at: null, waitlist_enabled: false },
    ];
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => root.render(<MyApplicationsPage />));
  });
  afterEach(() => {
    state.forms = [];
    act(() => root.unmount());
    container.remove();
  });

  it("says there are no places and offers the waitlist instead of applying", () => {
    const action = (id: number) => container.querySelector(`a[href="/my-applications/${id}"]`);
    expect(action(20)?.textContent).toBe("joinWaitlist: Full");
    expect(container.textContent).toContain("WaitlistFull");
    expect(action(21)?.textContent).toBe("applyNow: Open");
  });
});
