import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { PublicScheduleItem } from "@/lib/logistics";
import { ScheduleCalendar } from "./schedule-calendar";

// H70: the day view names each block with its time and title; read-only has no controls.

vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
const api = vi.hoisted(() => ({ updateSchedule: vi.fn() }));
vi.mock("@/lib/logistics", () => ({ logisticsApi: api }));
const toasts = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: toasts }));
vi.mock("@/lib/public-content", () => ({ getPublicEvent: () => Promise.reject(new Error()) }));
vi.mock("@/lib/event-time", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/event-time")>()),
  useEventTimeZone: () => "UTC",
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const item = (id: number, from: string, to: string): PublicScheduleItem => ({
  id,
  title: `Item ${id}`,
  description: null,
  location: null,
  type: "talk",
  startsAt: `2026-10-13T${from}:00Z`,
  endsAt: `2026-10-13T${to}:00Z`,
  visibility: "shown",
  publishAt: null,
  audiences: [],
  primaryLanguage: "en",
  titleI18n: {},
  descriptionI18n: {},
});

async function mount(
  canEdit: boolean,
  items = [item(1, "10:00", "12:00"), item(2, "11:00", "11:30")],
  onUpdate?: (item: PublicScheduleItem) => void,
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<ScheduleCalendar items={items} canEdit={canEdit} onUpdate={onUpdate} />);
  });
  return { container, unmount: () => act(() => root.unmount()) };
}

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  },
);

describe("ScheduleCalendar", () => {
  it("puts overlapping items in side-by-side lanes with time and title", async () => {
    const view = await mount(true);
    const blocks = [...view.container.querySelectorAll<HTMLElement>("[data-item-id]")];
    expect(blocks.map((block) => block.textContent)).toEqual([
      "Item 110:00–12:00",
      "Item 211:00–11:30",
    ]);
    expect(blocks[0].style.left).not.toBe(blocks[1].style.left);
    view.unmount();
  });

  it("offers no editing controls when read-only", async () => {
    const view = await mount(false);
    expect(view.container.querySelector("[data-calendar-track]")).not.toBeNull();
    expect(view.container.querySelector("[data-item-id]")).toBeNull();
    expect(view.container.querySelector("input")).toBeNull();
    view.unmount();
  });

  it.each([
    ["shown", true],
    ["hidden", false],
  ] as const)("moves a %s activity at once, offering Undo only when published", async (visibility, undo) => {
    const original = { ...item(1, "10:00", "11:00"), visibility };
    const moved = {
      ...original,
      startsAt: "2026-10-13T10:30:00.000Z",
      endsAt: "2026-10-13T11:30:00.000Z",
    };
    api.updateSchedule.mockReset().mockResolvedValueOnce(moved).mockResolvedValueOnce(original);
    toasts.success.mockReset();
    const onUpdate = vi.fn();
    const view = await mount(true, [original], onUpdate);
    const block = view.container.querySelector<HTMLElement>('[data-item-id="1"]');
    await act(async () => {
      block?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    });
    expect(api.updateSchedule).toHaveBeenCalledWith(1, {
      startsAt: moved.startsAt,
      endsAt: moved.endsAt,
    });
    expect(onUpdate).toHaveBeenCalledWith(moved);
    expect(document.querySelector('[role="alertdialog"]')).toBeNull();
    expect(toasts.success).toHaveBeenCalledTimes(undo ? 1 : 0);
    if (undo) {
      expect(toasts.success.mock.calls[0][1].position).toBe("bottom-center");
      const action = toasts.success.mock.calls[0][1].action;
      expect(action.label).toBe("undo");
      await act(async () => action.onClick());
      expect(api.updateSchedule).toHaveBeenLastCalledWith(1, {
        startsAt: original.startsAt,
        endsAt: original.endsAt,
      });
      expect(onUpdate).toHaveBeenLastCalledWith(original);
    }
    view.unmount();
  });
});
