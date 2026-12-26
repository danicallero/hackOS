import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { setEventTimeZone } from "@/lib/event-time";
import { logisticsApi, type PublicScheduleItem } from "@/lib/logistics";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { ActivityRow } from "./schedule-activity-row";
import type { ColumnId } from "./schedule-table-config";

// #966

vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("@/lib/logistics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/logistics")>();
  return { ...actual, logisticsApi: { ...actual.logisticsApi, updateSchedule: vi.fn() } };
});

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

beforeAll(() => setEventTimeZone("Europe/Madrid"));
afterAll(() => setEventTimeZone(null));

const LIVE_CHECKBOX = '[aria-label="scheduleLiveActivityColumn"]';

function makeItem(
  liveActivityAudience: boolean | undefined,
  audiences: PublicScheduleItem["audiences"] = ["role:15"],
): PublicScheduleItem {
  return {
    id: 1,
    title: "Workshop",
    description: null,
    location: null,
    type: "workshop",
    requiresScan: false,
    startsAt: "2026-07-22T13:00:00.000Z",
    endsAt: "2026-07-22T14:00:00.000Z",
    visibility: "shown",
    publishAt: null,
    audiences,
    liveActivityAudience,
    primaryLanguage: "en",
    titleI18n: {},
    descriptionI18n: {},
  };
}

function mount(
  item: PublicScheduleItem,
  canEdit: boolean,
  onUpdate = vi.fn(),
  columns: ColumnId[] = ["liveActivity"],
) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <table>
        <tbody>
          <ActivityRow
            item={item}
            dayKey="2026-07-22"
            columns={columns}
            canEdit={canEdit}
            selected={false}
            onToggleSelected={() => {}}
            onUpdate={onUpdate}
            onOpenEdit={() => {}}
            onDuplicate={() => {}}
            onDelete={() => {}}
          />
        </tbody>
      </table>,
    );
  });
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function renderCell(liveActivityAudience: boolean | undefined): string {
  const view = mount(makeItem(liveActivityAudience), false);
  const text = view.container.querySelector("td")?.textContent ?? "";
  view.unmount();
  return text;
}

describe("ActivityRow liveActivity column", () => {
  it("reads yes when the entry shows a Live Activity", () => {
    expect(renderCell(true)).toBe("yesLabel");
  });

  it("reads no otherwise, including when the field is absent", () => {
    expect(renderCell(false)).toBe("noLabel");
    expect(renderCell(undefined)).toBe("noLabel");
  });

  it("is a read-only text for schedule:read viewers", () => {
    const view = mount(makeItem(true), false);
    expect(view.container.querySelector(LIVE_CHECKBOX)).toBeNull();
    view.unmount();
  });

  it("toggles inline through the schedule PATCH for editors", async () => {
    const updated = makeItem(true);
    vi.mocked(logisticsApi.updateSchedule).mockResolvedValue(updated);
    const onUpdate = vi.fn();
    const view = mount(makeItem(false), true, onUpdate);
    const checkbox = view.container.querySelector<HTMLButtonElement>(LIVE_CHECKBOX);
    expect(checkbox?.getAttribute("aria-label")).toBe("scheduleLiveActivityColumn");
    expect(checkbox?.disabled).toBe(false);
    await act(async () => {
      checkbox?.click();
    });
    expect(logisticsApi.updateSchedule).toHaveBeenCalledWith(1, { liveActivityAudience: true });
    expect(onUpdate).toHaveBeenCalledWith(updated);
    view.unmount();
  });

  it("stays editable for an item without audience, which is for everyone", () => {
    const view = mount(makeItem(false, []), true);
    const checkbox = view.container.querySelector<HTMLButtonElement>(LIVE_CHECKBOX);
    expect(checkbox?.disabled).toBe(false);
    view.unmount();
  });
});

describe("ActivityRow cells edited in place (H59)", () => {
  class StubResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", StubResizeObserver);
  const user = userEvent.setup();
  const press = (keys: string) => act(async () => user.keyboard(keys));
  const reason = (field: Element) =>
    document.getElementById(field.getAttribute("aria-describedby") ?? "")?.textContent;

  async function edit(item: PublicScheduleItem, column: ColumnId) {
    vi.clearAllMocks();
    stubRadixPointerMethods();
    vi.mocked(logisticsApi.updateSchedule).mockResolvedValue(item);
    const view = mount(item, true, vi.fn(), [column]);
    const cell = view.container.querySelector(`[data-schedule-column="${column}"]`)!;
    await act(async () => user.click(cell.querySelector("button")!));
    return { ...view, cell, field: () => cell.querySelector("input")! };
  }
  const undo = () => act(async () => vi.mocked(toast.success).mock.calls[0][1]?.undo?.());

  it("explains an impossible time and a too long day beside the field", async () => {
    const { field, unmount } = await edit(makeItem(false), "ends");
    await act(async () => user.clear(field()));
    await press("25:99{Enter}");
    expect(reason(field())).toBe("timeOfDayInvalid");
    expect(document.activeElement).toBe(field());
    await act(async () => user.clear(field()));
    await press("14:00{Enter}");
    expect(reason(field())).toBe("inlineTimeRollTooLong");
    expect(logisticsApi.updateSchedule).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    unmount();
  });

  it("undoes a time that rolled past midnight to the exact instant", async () => {
    const item = {
      ...makeItem(false),
      startsAt: "2026-07-22T21:00:00.000Z",
      endsAt: "2026-07-22T21:30:00.000Z",
    };
    const { field, unmount } = await edit(item, "ends");
    await act(async () => user.clear(field()));
    await press("00:30{Enter}");
    expect(logisticsApi.updateSchedule).toHaveBeenLastCalledWith(1, {
      startsAt: item.startsAt,
      endsAt: "2026-07-22T22:30:00.000Z",
    });
    await undo();
    expect(logisticsApi.updateSchedule).toHaveBeenLastCalledWith(1, { endsAt: item.endsAt });
    unmount();
  });

  it("undoes a location with its translations", async () => {
    const locationI18n = { en: "Hall", es: "Sala", gl: "Sala" };
    const { field, unmount } = await edit(
      { ...makeItem(false), location: "Hall", locationI18n },
      "location",
    );
    await act(async () => user.clear(field()));
    await press("Yard{Enter}");
    expect(logisticsApi.updateSchedule).toHaveBeenLastCalledWith(1, { location: "Yard" });
    await undo();
    expect(logisticsApi.updateSchedule).toHaveBeenLastCalledWith(1, { locationI18n });
    unmount();
  });

  it("saves who sees it at once, without Undo", async () => {
    const { unmount } = await edit(makeItem(false), "status");
    const hidden = [...document.querySelectorAll('[role="menuitemradio"]')].find(
      (option) => option.textContent === "hiddenOption",
    )!;
    await act(async () => user.click(hidden));
    expect(logisticsApi.updateSchedule).toHaveBeenLastCalledWith(1, { visibility: "hidden" });
    expect(toast.success).not.toHaveBeenCalled();
    unmount();
  });

  it("keeps the time of a publish date when the focus goes between its two inputs", async () => {
    const item = {
      ...makeItem(false),
      visibility: "hidden" as const,
      publishAt: "2026-07-20T07:30:00.000Z",
    };
    const { cell, unmount } = await edit(item, "publishAt");
    const [date, time] = cell.querySelectorAll("input");
    expect(document.activeElement).toBe(date);
    await act(async () => user.click(time));
    expect(logisticsApi.updateSchedule).not.toHaveBeenCalled();
    expect(cell.querySelectorAll("input")).toHaveLength(2);
    await press("{Enter}");
    expect(cell.querySelector("input")).toBeNull();
    expect(logisticsApi.updateSchedule).not.toHaveBeenCalled();
    unmount();
  });

  it.each([
    "status",
    "audience",
    "owners",
    "publishAt",
  ] as const)("arrives at %s without opening it, and names its field", async (column) => {
    stubRadixPointerMethods();
    const item = { ...makeItem(false), visibility: "hidden" as const, notes: "Bring cables" };
    const view = mount(item, true, vi.fn(), ["notes", column]);
    const button = (id: string) =>
      view.container.querySelector<HTMLElement>(`[data-schedule-column="${id}"] button`)!;
    button("notes").focus();
    await press("{ArrowRight}");
    await vi.waitFor(() => expect(document.activeElement).toBe(button(column)));
    expect(document.querySelector("[role=menu], [role=dialog], input[data-part=date]")).toBeNull();
    expect(button(column).textContent).toMatch(/^editScheduleFieldAria: ./);
    await press("a");
    expect(
      document.querySelector("[role=menu], [role=dialog], input[data-part=date]"),
    ).not.toBeNull();
    view.unmount();
  });
});
