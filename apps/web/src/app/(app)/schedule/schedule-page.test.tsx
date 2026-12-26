import { CAPABILITIES } from "@hackos/shared/capabilities";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicScheduleItem } from "@/lib/logistics";
import { apiFailure } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";
import SchedulePage from "./page";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

// jsdom has no layout to drag over, so the drop is reported by hand.
const drag = vi.hoisted(() => ({ end: (_event: unknown) => {} }));
vi.mock("@/components/common/sortable-area", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/components/common/sortable-area")>();
  return {
    ...original,
    SortableArea: (props: React.ComponentProps<typeof original.SortableArea>) => {
      drag.end = props.onDragEnd as typeof drag.end;
      return <original.SortableArea {...props} />;
    },
  };
});

const screen = setupScreen();
const { net } = screen;

const item = (id: number, patch: Partial<PublicScheduleItem> = {}): PublicScheduleItem => ({
  id,
  title: `Talk ${id}`,
  description: null,
  location: null,
  type: "workshop",
  startsAt: `2026-03-0${id}T09:00:00.000Z`,
  endsAt: `2026-03-0${id}T10:30:00.000Z`,
  visibility: "hidden",
  publishAt: null,
  audiences: [],
  primaryLanguage: "en",
  titleI18n: { en: `Talk ${id}` },
  descriptionI18n: {},
  ...patch,
});

async function open(items = [item(1), item(2)], ...selected: number[]) {
  net.reply("GET /api/schedule", { items });
  await screen.open(<SchedulePage />, [CAPABILITIES.SCHEDULE_MANAGE]);
  await screen.shows("Talk 1");
  for (const id of selected)
    await screen.click("checkbox", text("selectRowNamed", { name: `Talk ${id}` }));
}

const drop = (id: number, over: object) =>
  act(async () => drag.end({ active: { id: `item-${id}` }, over }));

beforeEach(() => {
  drag.end = () => {};
});

describe("moving an activity to another day (H59)", () => {
  it("keeps its time and its length", async () => {
    await open();
    net.reply(
      "PATCH /api/schedule/1",
      item(1, { startsAt: "2026-03-02T09:00:00.000Z", endsAt: "2026-03-02T10:30:00.000Z" }),
    );
    await drop(1, { id: "day-2026-03-02", data: { current: { date: "2026-03-02" } } });
    await screen.until(() =>
      expect(net.writes()).toEqual([
        [
          "PATCH /api/schedule/1",
          { startsAt: "2026-03-02T09:00:00.000Z", endsAt: "2026-03-02T10:30:00.000Z" },
        ],
      ]),
    );
  });

  it("sends nothing when it is dropped on its own day", async () => {
    await open();
    await drop(1, { id: "day-2026-03-01", data: { current: { date: "2026-03-01" } } });
    expect(net.writes()).toEqual([]);
  });

  it("says when it could not be moved", async () => {
    await open();
    net.reply("PATCH /api/schedule/1", () => apiFailure(500, "internal"));
    await drop(1, { id: "day-2026-03-02", data: { current: { date: "2026-03-02" } } });
    await screen.shows(text("toastMoveActivity"));
    expect(net.requests("PATCH /api/schedule/1")).toHaveLength(1);
  });
});

describe("deleting an activity (H45)", () => {
  it("deletes the one chosen, only once confirmed", async () => {
    await open();
    await screen.click("button", text("rowActionsAria", { name: "Talk 2" }));
    await screen.click("menuitem", text("deleteItemAria"));
    await screen.find("alertdialog", text("deleteScheduleItemConfirmTitle", { title: "Talk 2" }));
    expect(net.writes()).toEqual([]);
    net.reply("GET /api/schedule", { items: [item(1)] });
    await screen.click("button", text("deleteAction"));
    await screen.shows(text("scheduleItemDeleted"));
    expect(net.writes()).toEqual([["DELETE /api/schedule/2", undefined]]);
    await screen.until(() => expect(pageText()).not.toContain("Talk 2"));
  });
});

describe("showing and hiding several activities (H48)", () => {
  const VISIBILITY = "POST /api/schedule/visibility";
  const undo = text("undo");

  it("undoes only what it changed", async () => {
    await open([item(1), item(2, { visibility: "shown" }), item(3)], 1, 2);
    await screen.click("button", text("scheduleShowItems"));
    await screen.shows(text("itemsShown"));
    await screen.click("button", undo);
    await screen.until(() =>
      expect(net.writes()).toEqual([
        [VISIBILITY, { ids: [1, 2], visibility: "shown" }],
        [VISIBILITY, { ids: [1], visibility: "hidden" }],
      ]),
    );
  });

  it.each([
    [
      "a publication time would be lost",
      { visibility: "shown", publishAt: "2026-02-01T09:00:00Z" },
    ],
    ["nothing changed", { visibility: "hidden" }],
  ] as const)("offers no Undo when %s", async (_case, patch) => {
    await open([item(1, patch)], 1);
    await screen.click("button", text("scheduleHideItems"));
    await screen.shows(text("itemsHidden"));
    expect(net.writes()).toEqual([[VISIBILITY, { ids: [1], visibility: "hidden" }]]);
    expect(screen.has("button", undo)).toBe(false);
  });

  it("keeps the selection when they could not be changed", async () => {
    await open(undefined, 1);
    net.reply(VISIBILITY, () => apiFailure(500, "internal"));
    await screen.click("button", text("scheduleShowItems"));
    await screen.shows(text("toastActivityVisibility"));
    await screen.shows(text("selectedCount", { count: 1 }));
    expect(pageText()).not.toContain(text("itemsShown"));
  });
});

it("offers no editing to who can only read the programme (H45)", async () => {
  net.reply("GET /api/schedule", { items: [item(1)] });
  await screen.open(<SchedulePage />, [CAPABILITIES.SCHEDULE_READ]);
  await screen.shows("Talk 1");
  expect(screen.has("checkbox", /./)).toBe(false);
  expect(screen.has("button", text("rowActionsAria", { name: "Talk 1" }))).toBe(false);
});

it("sends an activity added in place, inside the free gap (H59)", async () => {
  await open([
    item(1),
    item(2, { startsAt: "2026-03-01T10:45:00.000Z", endsAt: "2026-03-01T12:00:00.000Z" }),
  ]);
  // The slots are before, between and after the two activities.
  await screen.press(document.querySelectorAll(`[aria-label="${text("insertActivityHere")}"]`)[1]);
  await screen.type(text("newActivityTitleLabel"), "Closing");
  await screen.click("button", text("newItem"));
  await screen.shows(text("scheduleItemCreated"));
  expect(net.requests("POST /api/schedule")[0].body).toMatchObject({
    title: "Closing",
    // H50
    titleLanguage: "en",
    startsAt: "2026-03-01T10:30:00.000Z",
    endsAt: "2026-03-01T10:45:00.000Z",
  });
});

describe("the reader's language (H50)", () => {
  const translated = item(1, {
    title: "Taller 1",
    primaryLanguage: "es",
    titleI18n: { en: "Talk 1" },
    location: "Sala azul",
    locationI18n: { es: "Sala azul", gl: "", en: "Blue room" },
  });

  it("names an activity in it, and keeps the original where nothing was translated", async () => {
    await open([
      translated,
      item(2, { title: "Sin traducir", primaryLanguage: "es", titleI18n: {} }),
    ]);
    await screen.shows("Blue room");
    await screen.shows("Sin traducir");
    expect(pageText()).not.toContain("Taller 1");
    expect(screen.has("checkbox", text("selectRowNamed", { name: "Talk 1" }))).toBe(true);
  });

  it("opens the activity the Translations page links to, once", async () => {
    net.reply("GET /api/schedule", { items: [translated, item(2)] });
    window.history.replaceState(null, "", "/schedule?edit=1");
    await screen.open(<SchedulePage />, [CAPABILITIES.SCHEDULE_MANAGE]);
    await screen.until(() =>
      expect(document.querySelector<HTMLTextAreaElement>("#schedule-title")?.value).toBe("Talk 1"),
    );
    expect(window.location.search).toBe("");
  });

  it("finds it by its name in any language", async () => {
    await open([translated, item(2)]);
    await screen.type(text("searchSchedulePlaceholder"), "taller");
    await screen.until(() => expect(pageText()).not.toContain("Talk 2"));
    expect(pageText()).toContain("Talk 1");
  });
});
