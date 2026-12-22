import { EVENTS } from "@hackos/shared/events";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { announcementContent } from "@/components/public/announcement-content";
import type { RoomView } from "@/lib/queue";
import { balancedRows, groupRoomsByQueue, paginateGroups, roomColumns } from "./rooms-view";
import { activeAnnouncement, TvDisplay } from "./tv-display";

const { pending, useEventSource } = vi.hoisted(() => ({
  pending: new Promise<never>(() => undefined),
  useEventSource: vi.fn(() => ({ connected: true })),
}));

vi.mock("@/hooks/use-event-source", () => ({ useEventSource }));
vi.mock("@/components/common/spinner", () => ({ Spinner: () => <span /> }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/api", () => ({ api: { get: () => pending } }));
vi.mock("@/lib/queue", () => ({ getAllRoomViews: () => pending }));
vi.mock("@/lib/logistics", () => ({ logisticsApi: { publicSchedule: () => pending } }));
vi.mock("@/hooks/use-fit-to-viewport", () => ({
  useFitToViewport: () => ({
    containerRef: { current: null },
    contentRef: { current: null },
    scale: 1,
    containerWidth: 0,
    contentWidthPercent: 100,
  }),
}));
vi.mock("@/lib/tv", () => ({
  DEFAULT_ROTATION_SECONDS: 30,
  getTvState: () => pending,
  getTvVenueConfig: () => pending,
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

describe("TvDisplay public realtime boundary", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    root = undefined;
    container = undefined;
    useEventSource.mockClear();
  });

  it("subscribes once to the payload-free public TV invalidations", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => root?.render(<TvDisplay />));

    expect(useEventSource).toHaveBeenCalledOnce();
    expect(useEventSource).toHaveBeenCalledWith(
      "public-tv",
      expect.objectContaining({ events: [EVENTS.DATA_CHANGED] }),
    );
    expect(useEventSource).not.toHaveBeenCalledWith("public-content", expect.anything());
    expect(useEventSource).not.toHaveBeenCalledWith("queue", expect.anything());
  });
});

describe("TV announcement layers", () => {
  const announcements = [
    {
      id: 1,
      title: "Integrated",
      body: "Below the content",
      publishAt: null,
      expiresAt: null,
      screenPlacement: "embedded" as const,
    },
    {
      id: 2,
      title: "Urgent",
      body: "All screens",
      publishAt: null,
      expiresAt: null,
      screenPlacement: "fullscreen" as const,
    },
  ];

  it("selects the first active notice of each placement in feed order", () => {
    expect(activeAnnouncement(announcements, "fullscreen")?.title).toBe("Urgent");
    expect(activeAnnouncement(announcements, "embedded")?.title).toBe("Integrated");
  });

  it("rotates between multiple notices sharing a placement by wall-clock time", () => {
    const rotationMs = 30_000;
    const shared = [
      {
        id: 10,
        title: "First",
        body: "",
        publishAt: null,
        expiresAt: null,
        screenPlacement: "fullscreen" as const,
      },
      {
        id: 11,
        title: "Second",
        body: "",
        publishAt: null,
        expiresAt: null,
        screenPlacement: "fullscreen" as const,
      },
      {
        id: 12,
        title: "Third",
        body: "",
        publishAt: null,
        expiresAt: null,
        screenPlacement: "fullscreen" as const,
      },
    ];
    const cycleMs = rotationMs * shared.length;
    const base = Math.floor(Date.now() / cycleMs) * cycleMs;
    vi.useFakeTimers();
    try {
      vi.setSystemTime(base);
      expect(activeAnnouncement(shared, "fullscreen")?.title).toBe("First");
      vi.setSystemTime(base + rotationMs);
      expect(activeAnnouncement(shared, "fullscreen")?.title).toBe("Second");
      vi.setSystemTime(base + rotationMs * 2);
      expect(activeAnnouncement(shared, "fullscreen")?.title).toBe("Third");
      vi.setSystemTime(base + rotationMs * 3);
      expect(activeAnnouncement(shared, "fullscreen")?.title).toBe("First");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores inbox-only notices on venue screens", () => {
    expect(
      activeAnnouncement(
        [
          {
            id: 3,
            title: "Inbox only",
            body: "No wall display",
            publishAt: null,
            expiresAt: null,
            screenPlacement: "none",
          },
        ],
        "fullscreen",
      ),
    ).toBeUndefined();
  });

  it("uses the current language when available and falls back field-by-field to base copy", () => {
    const notice = {
      id: 4,
      title: "Cena lista",
      body: "Comedor principal",
      translations: { en: { title: "Dinner is ready", body: "" } },
      publishAt: null,
      expiresAt: null,
      screenPlacement: "embedded" as const,
    };
    expect(announcementContent(notice, "en")).toEqual({
      title: "Dinner is ready",
      body: "Comedor principal",
    });
    expect(announcementContent(notice, "gl")).toEqual({
      title: "Cena lista",
      body: "Comedor principal",
    });
  });
});

const room = (id: number, queueGroupId: number | null) =>
  ({
    room: { id, name: `Room ${id}` },
    challenge: queueGroupId === null ? null : { queue_group_id: queueGroupId },
  }) as unknown as RoomView;

describe("TV rooms wall layout", () => {
  it("keeps rooms of one shared queue in a single group, in feed order", () => {
    const groups = groupRoomsByQueue([room(1, 7), room(2, null), room(3, 7)]);
    expect(groups.map((group) => group.rooms.map((r) => r.room.id))).toEqual([[1, 3], [2]]);
  });

  it("chooses a fixed column count by rooms on the page", () => {
    expect([1, 3, 4, 6, 7, 12, 13, 15].map((n) => roomColumns(n, false))).toEqual([
      1, 3, 3, 3, 4, 5, 5, 5,
    ]);
    expect([4, 9].map((n) => roomColumns(n, true))).toEqual([2, 3]);
    expect(roomColumns(8, false, 5)).toBe(5);
  });

  it("fills every row evenly, without a hole at the end", () => {
    const sizes = (rooms: RoomView[], columns: number) =>
      balancedRows(groupRoomsByQueue(rooms), columns).map((row) =>
        row.reduce((sum, group) => sum + group.rooms.length, 0),
      );
    const singles = (count: number) =>
      Array.from({ length: count }, (_, index) => room(index + 1, null));
    expect(sizes(singles(9), 5)).toEqual([5, 4]);
    expect(sizes(singles(6), 4)).toEqual([3, 3]);
    const shared = Array.from({ length: 5 }, (_, index) => room(index + 20, 7));
    expect(sizes([...shared, ...singles(4)], 5)).toEqual([5, 4]);
    // A queue wider than the page keeps a row to itself.
    expect(sizes([...shared, ...singles(4)], 3)).toEqual([5, 2, 2]);
    expect(sizes([], 3)).toEqual([]);
  });

  it("pages after 15 rooms without splitting a shared queue", () => {
    const rooms = [
      ...Array.from({ length: 12 }, (_, index) => room(index + 1, null)),
      room(13, 9),
      room(14, 9),
      room(15, 9),
      room(16, 9),
    ];
    const pages = paginateGroups(groupRoomsByQueue(rooms));
    expect(pages.map((page) => page.reduce((sum, group) => sum + group.rooms.length, 0))).toEqual([
      12, 4,
    ]);
  });
});
