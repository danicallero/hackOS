import { userEvent } from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MealPlan } from "@/lib/meal-plan";
import { resetServerStateForTests } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { MealPlanSection } from "./meal-plan-section";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const mocks = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), canManage: true }));

vi.mock("@/lib/api", () => ({
  api: { get: mocks.get, put: mocks.put },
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
  pickText: (text: Record<string, string> | null) => text?.en ?? "",
}));
vi.mock("@/lib/session", () => ({ useCan: () => mocks.canManage }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));

const PLAN: MealPlan = {
  confirmedAt: null,
  cutoffHours: 24,
  meals: [
    {
      activityId: 1,
      name: "Lunch",
      nameI18n: null,
      startsAt: "2026-10-20T12:00:00.000Z",
      endsAt: "2026-10-20T13:00:00.000Z",
      location: null,
      attending: true,
      locked: false,
    },
    {
      activityId: 2,
      name: "Breakfast",
      nameI18n: null,
      startsAt: "2026-10-11T08:00:00.000Z",
      endsAt: "2026-10-11T09:00:00.000Z",
      location: null,
      attending: false,
      locked: true,
    },
  ],
};

stubRadixPointerMethods();
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

describe("MealPlanSection (#933)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetServerStateForTests();
    mocks.canManage = true;
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    mocks.get.mockReset();
    mocks.put.mockReset();
  });

  async function render(userId = 7) {
    await act(async () => {
      root.render(<MealPlanSection userId={userId} />);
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

  it("reuses the settled meal plan on remount (#1503)", async () => {
    mocks.get.mockResolvedValue(PLAN);
    await render();
    act(() => root.unmount());
    root = createRoot(container);
    await render();
    expect(mocks.get).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(2);
  });

  it("renders nothing for a non-sponsor", async () => {
    const { ApiError } = await import("@/lib/api");
    // The API's actual shape: a generic 403 whose details name the reason.
    mocks.get.mockRejectedValue(
      new ApiError(403, "forbidden", "Only sponsor representatives have a meal plan", {
        code: "meal_plan_not_eligible",
      }),
    );
    await render();
    expect(container.textContent).toBe("");
  });

  it("still reports a 403 that is not about the sponsor role", async () => {
    const { ApiError } = await import("@/lib/api");
    mocks.get.mockRejectedValue(new ApiError(403, "forbidden", "Missing required capability"));
    await render();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "couldNotLoadUserMealPlan",
    );
  });

  it("shows other load failures with a retry", async () => {
    const { ApiError } = await import("@/lib/api");
    mocks.get
      .mockRejectedValueOnce(new ApiError(503, "unavailable", "down"))
      .mockResolvedValueOnce(PLAN);
    await render();
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "couldNotLoadUserMealPlan",
    );
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[role="alert"] button')?.click(),
    );
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it("clears the previous user's plan when the user changes", async () => {
    let resolveNext: (plan: MealPlan) => void = () => undefined;
    mocks.get
      .mockResolvedValueOnce(PLAN)
      .mockReturnValueOnce(new Promise((resolve) => (resolveNext = resolve)));
    await render(7);
    expect(rows()).toHaveLength(2);
    await render(8);
    expect(mocks.get).toHaveBeenLastCalledWith("/api/users/8/meal-plan", {
      signal: expect.any(AbortSignal),
    });
    expect(rows()).toHaveLength(0);
    await act(async () => resolveNext({ ...PLAN, meals: [PLAN.meals[0]] }));
    expect(rows()).toHaveLength(1);
  });

  it("writes each answer out, with no ticks and no save button", async () => {
    const unanswered = { ...PLAN.meals[0], activityId: 3, attending: null };
    mocks.get.mockResolvedValue({ ...PLAN, meals: [...PLAN.meals, unanswered] });
    await render();
    expect(container.querySelector("h2")?.textContent).toBe("mealPlanTitle");
    expect(container.querySelector('[role="checkbox"]')).toBeNull();
    expect(container.textContent).not.toContain("saveChanges");
    expect(rows()[0]).toContain("mealWillAttend");
    expect(rows()[1]).toContain("mealWillNotAttend");
    expect(rows()[2]).toContain("columnUnanswered");
  });

  it("saves only the meal that was answered, so the others keep having no answer", async () => {
    const unanswered = { ...PLAN.meals[0], activityId: 3, attending: null };
    const other = { ...unanswered, activityId: 4 };
    mocks.get.mockResolvedValue({ ...PLAN, meals: [unanswered, other] });
    mocks.put.mockResolvedValue({ ...PLAN, meals: [{ ...unanswered, attending: true }, other] });
    await render();
    await choose(0, "mealWillAttend");
    expect(mocks.put).toHaveBeenCalledExactlyOnceWith("/api/users/7/meal-plan", {
      meals: [{ activityId: 3, attending: true }],
    });
    expect(rows()[0]).toContain("mealWillAttend");
    expect(rows()[1]).toContain("columnUnanswered");
    expect(vi.mocked(toast.success).mock.calls.at(-1)?.[1]?.undo).toBeUndefined();
  });

  it("does not offer to clear an answer, and can undo a change", async () => {
    mocks.get.mockResolvedValue(PLAN);
    mocks.put.mockResolvedValue({ ...PLAN, meals: [{ ...PLAN.meals[0], attending: false }] });
    await render();
    await act(async () => userEvent.click(answers()[0]));
    expect(
      [...document.querySelectorAll('[role="option"]')].map((option) => option.textContent),
    ).toEqual(["mealWillAttend", "mealWillNotAttend"]);
    await act(async () => userEvent.keyboard("{Escape}"));
    await choose(0, "mealWillNotAttend");
    await act(async () => vi.mocked(toast.success).mock.calls.at(-1)?.[1]?.undo?.());
    expect(mocks.put.mock.calls.map(([, body]) => body)).toEqual([
      { meals: [{ activityId: 1, attending: false }] },
      { meals: [{ activityId: 1, attending: true }] },
    ]);
  });

  it("says why an answer was refused and reads the plan again", async () => {
    const { ApiError } = await import("@/lib/api");
    mocks.get.mockResolvedValue(PLAN);
    mocks.put.mockRejectedValue(new ApiError(409, "conflict", "locked"));
    await render();
    await choose(0, "mealWillNotAttend");
    expect(toast.error).toHaveBeenCalled();
    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(rows()[0]).toContain("mealWillAttend");
  });

  it("closes only the locked meals", async () => {
    mocks.get.mockResolvedValue(PLAN);
    await render();
    expect(answers()).toHaveLength(1);
    expect(rows()[1]).toContain("mealPlanClosed");
  });

  it("is read-only without meal-plans:manage", async () => {
    mocks.canManage = false;
    mocks.get.mockResolvedValue(PLAN);
    await render();
    expect(answers()).toHaveLength(0);
    expect(rows()[0]).toContain("mealWillAttend");
  });
});
