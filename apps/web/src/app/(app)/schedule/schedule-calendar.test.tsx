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

async function mount(canEdit: boolean) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <ScheduleCalendar
        items={[item(1, "10:00", "12:00"), item(2, "11:00", "11:30")]}
        canEdit={canEdit}
      />,
    );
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
});
