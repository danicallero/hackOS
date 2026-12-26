import { userEvent } from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StaffRsvpItem } from "@/lib/rsvp";
import { resetServerStateForTests } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { RsvpSection } from "./rsvp-section";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const mocks = vi.hoisted(() => ({ get: vi.fn(), passes: vi.fn(), put: vi.fn(), canManage: true }));

vi.mock("@/lib/api", () => ({
  api: {
    get: (path: string, options: unknown) =>
      path.endsWith("/activity") ? mocks.passes() : mocks.get(path, options),
    put: mocks.put,
  },
  ApiError: class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message?: string,
      public details?: unknown,
    ) {
      super(message ?? code);
    }
  },
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/session", () => ({ useCan: () => mocks.canManage }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));

const item = (
  activityId: number,
  name: string,
  date: string,
  extra: Partial<StaffRsvpItem> = {},
) => ({
  activityId,
  name,
  description: null,
  date,
  closesAt: date,
  location: null,
  answer: null,
  locked: false,
  isMeal: true,
  passDue: false,
  ...extra,
});
const LUNCH: StaffRsvpItem = item(1, "Lunch", "2026-10-20T12:00:00.000Z", { answer: "yes" });
const BREAKFAST: StaffRsvpItem = item(2, "Breakfast", "2026-10-21T08:00:00.000Z", {
  answer: "no",
  locked: true,
});
const ITEMS = [LUNCH, BREAKFAST];

stubRadixPointerMethods();
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

describe("RsvpSection (#933)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetServerStateForTests();
    mocks.canManage = true;
    mocks.passes.mockResolvedValue({ passes: [] });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    mocks.get.mockReset();
    mocks.passes.mockReset();
    mocks.put.mockReset();
  });

  async function render(userId = 7) {
    await act(async () => {
      root.render(<RsvpSection userId={userId} />);
      await Promise.resolve();
    });
  }

  const answers = () => [...container.querySelectorAll<HTMLButtonElement>('[role="combobox"]')];
  const rows = () =>
    [...container.querySelectorAll("[data-slot=row-list] > li")].map((row) => row.textContent);

  async function choose(index: number, option: string) {
    await act(async () => userEvent.click(answers()[index]));
    const item = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (candidate) => candidate.textContent === option,
    );
    await act(async () => userEvent.click(item as HTMLElement));
  }

  it("reuses the settled list on remount (#1503)", async () => {
    mocks.get.mockResolvedValue({ items: ITEMS });
    await render();
    act(() => root.unmount());
    root = createRoot(container);
    await render();
    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(2);
  });

  it("renders nothing for somebody who is asked nothing", async () => {
    mocks.get.mockResolvedValue({ items: [] });
    await render();
    expect(container.textContent).toBe("");
  });

  it("shows load failures with a retry", async () => {
    const { ApiError } = await import("@/lib/api");
    mocks.get
      .mockRejectedValueOnce(new ApiError(503, "unavailable", "down"))
      .mockResolvedValueOnce({ items: ITEMS });
    await render();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain("couldNotLoadRsvps");
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[role="alert"] button')?.click(),
    );
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it("clears the previous person's answers when the person changes", async () => {
    let resolveNext: (list: { items: StaffRsvpItem[] }) => void = () => undefined;
    mocks.get
      .mockResolvedValueOnce({ items: ITEMS })
      .mockReturnValueOnce(new Promise((resolve) => (resolveNext = resolve)));
    await render(7);
    expect(rows()).toHaveLength(2);
    await render(8);
    expect(mocks.get).toHaveBeenLastCalledWith("/api/users/8/rsvps", {
      signal: expect.any(AbortSignal),
    });
    expect(rows()).toHaveLength(0);
    await act(async () => resolveNext({ items: [LUNCH] }));
    expect(rows()).toHaveLength(1);
  });

  it("lists meals and activities together in time order, each with its answer", async () => {
    const talk = item(3, "Talk", "2026-10-19T09:00:00.000Z", { isMeal: false });
    const visit = item(4, "Visit", "2026-10-22T09:00:00.000Z", { isMeal: false, answer: "unsure" });
    mocks.get.mockResolvedValue({ items: [visit, ...ITEMS, talk] });
    await render();
    expect(container.querySelector("h2")?.textContent).toBe("profileRsvpTitle");
    expect(container.querySelector('[role="checkbox"]')).toBeNull();
    expect(container.textContent).not.toContain("saveChanges");
    const expected = [
      ["Talk", "rsvpUnanswered"],
      ["Lunch", "rsvpWillAttend"],
      ["Breakfast", "rsvpWillNotAttend"],
      ["Visit", "rsvpUnsure"],
    ];
    expect(rows()).toHaveLength(expected.length);
    expected.forEach(([name, answer], index) => {
      expect(rows()[index]).toContain(name);
      expect(rows()[index]).toContain(answer);
    });
  });

  it("saves only the answer that changed, so the others keep having none", async () => {
    const first = { ...LUNCH, answer: null };
    const other = item(4, "Dinner", "2026-10-20T20:00:00.000Z");
    mocks.get.mockResolvedValue({ items: [first, other] });
    mocks.put.mockResolvedValue({ items: [LUNCH, other] });
    await render();
    await choose(0, "rsvpWillAttend");
    expect(mocks.put).toHaveBeenCalledExactlyOnceWith("/api/users/7/rsvps", {
      answers: [{ activityId: 1, answer: "yes" }],
    });
    expect(rows()[0]).toContain("rsvpWillAttend");
    expect(rows()[1]).toContain("rsvpUnanswered");
    expect(vi.mocked(toast.success).mock.calls.at(-1)?.[1]?.undo).toBeUndefined();
  });

  it("does not offer to clear an answer, and can undo a change", async () => {
    mocks.get.mockResolvedValue({ items: ITEMS });
    mocks.put.mockResolvedValue({ items: [{ ...LUNCH, answer: "no" }, BREAKFAST] });
    await render();
    await act(async () => userEvent.click(answers()[0]));
    expect(
      [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
    ).toEqual(["rsvpWillAttend", "rsvpWillNotAttend", "rsvpUnsure"]);
    await act(async () => userEvent.keyboard("{Escape}"));
    await choose(0, "rsvpWillNotAttend");
    await act(async () => vi.mocked(toast.success).mock.calls.at(-1)?.[1]?.undo?.());
    expect(mocks.put.mock.calls.map(([, body]) => body)).toEqual([
      { answers: [{ activityId: 1, answer: "no" }] },
      { answers: [{ activityId: 1, answer: "yes" }] },
    ]);
  });

  it("says why an answer was refused and reads the list again", async () => {
    const { ApiError } = await import("@/lib/api");
    mocks.get.mockResolvedValue({ items: ITEMS });
    mocks.put.mockRejectedValue(new ApiError(409, "conflict", "locked"));
    await render();
    await choose(0, "rsvpWillNotAttend");
    expect(toast.error).toHaveBeenCalled();
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(rows()[0]).toContain("rsvpWillAttend");
  });

  it("closes only the locked answers", async () => {
    mocks.get.mockResolvedValue({ items: ITEMS });
    await render();
    expect(answers()).toHaveLength(1);
    expect(rows()[1]).toContain("rsvpAnswerClosed");
  });

  describe("without meal-plans:manage", () => {
    beforeEach(() => {
      mocks.canManage = false;
    });

    it("reads every answer through the same route and changes none", async () => {
      mocks.get.mockResolvedValue({ items: ITEMS });
      await render();
      expect(mocks.get).toHaveBeenCalledExactlyOnceWith("/api/users/7/rsvps", {
        signal: expect.any(AbortSignal),
      });
      expect(answers()).toHaveLength(0);
      expect(rows()[0]).toContain("rsvpWillAttend");
    });

    it("reports a refusal", async () => {
      const { ApiError } = await import("@/lib/api");
      mocks.get.mockRejectedValueOnce(new ApiError(403, "forbidden", "Missing capability"));
      await render();
      expect(container.querySelector('[role="alert"]')?.textContent).toContain("couldNotLoadRsvps");
    });
  });

  describe("whether the person came (H25, H26)", () => {
    const pass = (id: number, activityId: number) => ({ id, activityId });
    const ended = { locked: true, passDue: true };
    const statuses = () =>
      [...container.querySelectorAll("[data-slot=row-list] > li")].map(
        (row) => row.querySelector("[data-slot=row-status]")?.textContent ?? null,
      );

    it("keeps the pass apart from the answer, whatever the answer was", async () => {
      mocks.get.mockResolvedValue({
        items: [
          item(1, "Yes, came", "2026-10-20T01:00:00.000Z", { ...ended, answer: "yes" }),
          item(2, "Yes, absent", "2026-10-20T02:00:00.000Z", { ...ended, answer: "yes" }),
          item(3, "No, came", "2026-10-20T03:00:00.000Z", { ...ended, answer: "no" }),
          item(4, "Silent, came", "2026-10-20T04:00:00.000Z", { ...ended, isMeal: false }),
        ],
      });
      mocks.passes.mockResolvedValue({ passes: [pass(1, 1), pass(2, 1), pass(3, 3), pass(4, 4)] });
      await render();
      expect(statuses()).toEqual([
        "rsvpMealServed",
        "rsvpNoPass",
        "rsvpMealServed",
        "rsvpActivityAttended",
      ]);
      ["rsvpWillAttend", "rsvpWillAttend", "rsvpWillNotAttend", "rsvpUnanswered"].forEach(
        (answer, index) => {
          expect(rows()[index]).toContain(answer);
        },
      );
    });

    it("says nothing about a missing pass before the end or without the passes", async () => {
      mocks.get.mockResolvedValue({ items: ITEMS });
      await render(7);
      expect(statuses()).toEqual([null, null]);
      mocks.get.mockResolvedValue({ items: [{ ...BREAKFAST, passDue: true }] });
      mocks.passes.mockRejectedValue(new Error("down"));
      await render(8);
      expect(rows()).toHaveLength(1);
      expect(statuses()).toEqual([null]);
    });
  });
});
