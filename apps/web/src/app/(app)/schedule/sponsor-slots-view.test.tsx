import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { LocaleProvider } from "@/lib/i18n";
import type { SponsorWorkspace } from "@/lib/sponsor-slots";
import { query } from "./live-query-mock";
import { SponsorScheduleTab } from "./sponsor-slots-view";

const slotsApi = vi.hoisted(() => ({
  claim: vi.fn(),
  createActivity: vi.fn(),
  deleteActivity: vi.fn(),
  release: vi.fn(),
  updateActivity: vi.fn(),
  workspaceOf: vi.fn(),
}));

vi.mock("@/lib/session", () => ({ useMe: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/schedule" }));
vi.mock("@/lib/sponsor-slots", () => ({ sponsorSlotsApi: slotsApi }));
vi.mock("@/hooks/use-live-query", () => import("./live-query-mock"));
vi.mock("@/hooks/use-live-reload", () => ({ useLiveReload: () => undefined }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

// T7: the grid sizes its viewport to the window.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    disconnect() {}
  },
);

const times = { startsAt: "2030-05-01T10:00:00.000Z", endsAt: "2030-05-01T11:00:00.000Z" };
const text = {
  description: null,
  primaryLanguage: "en" as const,
  titleI18n: {},
  descriptionI18n: {},
};

const workspace: SponsorWorkspace = {
  enterpriseId: 1,
  representatives: [],
  claimsLeft: 1,
  references: [],
  activities: [],
  slots: [
    {
      id: 10,
      ...times,
      location: "Room 1",
      claimedBy: null,
      content: { ...text, title: "Open talk", type: "talk", activityId: null },
    },
    { id: 11, ...times, location: "Room 2", claimedBy: { id: 2, name: "Globex" }, content: null },
  ],
};

const ACME = { id: 1, name: "Acme" };
const view = (
  <LocaleProvider>
    <SponsorScheduleTab company={ACME} />
  </LocaleProvider>
);

describe("SponsorScheduleTab (H68)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    for (const method of Object.values(slotsApi)) method.mockReset().mockResolvedValue({ id: 1 });
    query.refetch.mockReset();
    query.data = workspace;
    query.instructions = null;
    query.others = null;
  });

  it("names other companies' talks on their hours only while the page is shared", async () => {
    query.others = {
      activities: [
        {
          ...text,
          id: 9,
          scheduleId: 11,
          title: "Globex keynote",
          description: "Their pitch",
          type: "talk",
          guestSpeakers: [],
          speakers: [],
          enterprise: { id: 2, name: "Globex" },
        },
      ],
    };
    await act(async () => root.render(view));
    expect(container.textContent).not.toContain("Globex keynote");

    query.instructions = { body: { es: "" }, shared: true };
    await act(async () =>
      root.render(
        <LocaleProvider>
          <SponsorScheduleTab company={ACME} />
        </LocaleProvider>,
      ),
    );
    expect(hours("Globex")).toHaveLength(0);
    const theirHour = container.querySelector(
      '[data-calendar-track] [aria-label*="Globex keynote"]',
    );
    expect(theirHour?.textContent).toContain("Globex");
    expect(container.textContent).not.toContain("Their pitch");
  });

  it("shows the organisation's instructions above the hours", async () => {
    query.instructions = {
      body: {
        en: "One talk per company",
        es: "Una charla por empresa",
        gl: "Unha charla por empresa",
      },
      shared: false,
    };
    await act(async () => root.render(view));
    expect(container.textContent).toContain("Una charla por empresa");
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const buttons = (name: string) =>
    [...document.body.querySelectorAll("button")].filter((b) => b.textContent === name);

  const held = (activity: boolean): SponsorWorkspace => ({
    ...workspace,
    claimsLeft: 0,
    activities: activity
      ? [
          {
            ...text,
            id: 7,
            scheduleId: 12,
            title: "Our talk",
            type: "talk",
            guestSpeakers: ["Grace Guest"],
            speakers: [],
          },
        ]
      : [],
    slots: [
      ...workspace.slots,
      {
        id: 12,
        ...times,
        location: null,
        claimedBy: { id: 1, name: "Acme" },
        content: {
          ...text,
          title: "Sponsor workshop",
          type: "workshop",
          activityId: activity ? 7 : null,
        },
      },
    ],
  });

  const hours = (state: string) => [
    ...container.querySelectorAll<HTMLButtonElement>(
      `[data-calendar-track] button[aria-label*="${state}"]`,
    ),
  ];

  const pickHour = () => act(async () => hours("Reservar hora")[0]?.click());

  const chooseFromMenu = async (name: string) => {
    const enter = () => new KeyboardEvent("keydown", { key: "Enter", bubbles: true });
    const trigger = container.querySelector<HTMLButtonElement>('li [aria-haspopup="menu"]');
    await act(async () => {
      trigger?.focus();
      trigger?.dispatchEvent(enter());
    });
    const item = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (node) => node.textContent === name,
    );
    await act(async () => item?.click());
  };

  const click = (name: string) => act(async () => buttons(name)[0]?.click());

  const typeTitle = (value: string) =>
    act(() => {
      const title = document.querySelector<HTMLInputElement>("#talk-title");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(title, value);
      title?.dispatchEvent(new Event("input", { bubbles: true }));
    });

  it("books a free hour with its talk in one save", async () => {
    act(() => root.render(view));
    expect(container.textContent).toContain("Globex");
    expect(hours("Reservar hora")).toHaveLength(1);

    await pickHour();
    await act(async () => buttons("Reservar hora").at(-1)?.click());
    expect(document.querySelector('[role="alert"]')?.textContent).toBe("Escribe el título.");
    expect(slotsApi.createActivity).not.toHaveBeenCalled();
    typeTitle("Soldering");
    await act(async () => buttons("Reservar hora").at(-1)?.click());

    expect(slotsApi.createActivity).toHaveBeenCalledWith(1, {
      title: "Soldering",
      description: null,
      type: "talk",
      guestSpeakers: [],
      speakerUserIds: [],
      scheduleId: 10,
    });
    expect(slotsApi.claim).not.toHaveBeenCalled();
    expect(document.querySelector("#talk-title")).toBeNull();
  });

  it("says what a free hour is for and where, or that the place is undecided", () => {
    query.data = {
      ...workspace,
      slots: [
        workspace.slots[0],
        {
          ...workspace.slots[0],
          id: 13,
          location: null,
          content: { ...text, title: "Lab", type: "workshop", activityId: null },
        },
      ],
    };
    act(() => root.render(view));
    expect(hours("Reservar hora").map((block) => block.getAttribute("aria-label"))).toEqual([
      expect.stringMatching(/, Reservar hora, Charla, Room 1$/),
      expect.stringMatching(/, Reservar hora, Taller, Sala por confirmar$/),
    ]);
  });

  it("books the hour alone when the talk is not decided yet", async () => {
    act(() => root.render(view));
    await pickHour();
    await click("Reservar y completar luego");
    expect(slotsApi.claim).toHaveBeenCalledWith(1, 10);
    expect(slotsApi.createActivity).not.toHaveBeenCalled();
  });

  it("keeps what was typed when another company takes the hour first", async () => {
    slotsApi.createActivity.mockRejectedValue(
      new ApiError(409, "conflict", "taken", { code: "sponsor_slot_taken" }),
    );
    act(() => root.render(view));
    await pickHour();
    typeTitle("Soldering");
    await act(async () => buttons("Reservar hora").at(-1)?.click());

    expect(document.querySelector<HTMLInputElement>("#talk-title")?.value).toBe("Soldering");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("Otra empresa");
    expect(query.refetch).toHaveBeenCalled();
  });

  it("stops offering hours at the cap and says why", () => {
    query.data = held(true);
    act(() => root.render(view));
    expect(hours("Reservar hora")).toHaveLength(0);
    const closed = container.querySelector(
      '[data-calendar-track] [role="img"][aria-label*="Libre"]',
    );
    expect(closed?.textContent).toContain("Charla");
    expect(closed?.className).not.toContain("border-chart-1");
    expect(container.textContent).toContain("No te quedan reservas");
    expect(container.textContent).toContain("Our talk");
    expect(container.textContent).toContain("Grace Guest");
  });

  it("writes the talk for an hour booked without one, in the hour's category", async () => {
    query.data = held(false);
    act(() => root.render(view));

    await click("Completar charla");
    typeTitle("Soldering");
    await click("Guardar cambios");

    expect(slotsApi.createActivity).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ title: "Soldering", type: "workshop", scheduleId: 12 }),
    );
  });

  it("edits the talk, sending only the company's fields (H69)", async () => {
    query.data = held(true);
    act(() => root.render(view));

    await click("Editar o cambiar hora");
    await click("Guardar cambios");

    expect(slotsApi.updateActivity).toHaveBeenCalledWith(1, 7, {
      title: "Our talk",
      description: null,
      type: "talk",
      guestSpeakers: ["Grace Guest"],
      speakerUserIds: [],
      scheduleId: 12,
    });
  });

  it("gives a talk without an hour the one picked from the list", async () => {
    const own = held(true).activities.map((talk) => ({ ...talk, scheduleId: null }));
    query.data = { ...workspace, activities: own };
    act(() => root.render(view));
    expect(container.textContent).toContain("Sin hora");

    await pickHour();
    await act(async () => buttons("Reservar hora").at(-1)?.click());

    expect(slotsApi.updateActivity).toHaveBeenCalledWith(
      1,
      7,
      expect.objectContaining({ title: "Our talk", scheduleId: 10 }),
    );
  });

  const draft = (id: number, title: string) => ({
    ...(held(true).activities[0] as SponsorWorkspace["activities"][number]),
    id,
    title,
    scheduleId: null,
  });

  it("puts the talks first and booking below, with one way to create", () => {
    act(() => root.render(view));
    expect([...container.querySelectorAll("h2")].map((h) => h.textContent)).toEqual([
      "Tus charlas",
      "Reservar",
    ]);
    expect(container.textContent).toContain("Aún no hay charlas");
    expect(buttons("Nueva charla")).toHaveLength(1);
    query.data = { ...workspace, activities: [draft(7, "Soldering")] };
    act(() => root.render(<LocaleProvider key="next">{view.props.children}</LocaleProvider>));
    expect(buttons("Nueva charla")).toHaveLength(1);
  });

  it.each([
    ["there are no hours", { slots: [] }],
    ["the company has no bookings left", { claimsLeft: 0 }],
  ])("saves a draft without an hour when %s", async (_, without) => {
    query.data = { ...workspace, ...without };
    act(() => root.render(view));
    await click("Nueva charla");
    expect(document.querySelector<HTMLButtonElement>("#talk-hour")?.disabled).toBe(true);
    typeTitle("Soldering");
    await click("Guardar borrador");
    expect(slotsApi.createActivity).toHaveBeenCalledWith(
      1,
      expect.objectContaining({ title: "Soldering", scheduleId: undefined }),
    );
  });

  it("edits a draft without giving it an hour", async () => {
    query.data = { ...workspace, activities: [draft(7, "Soldering")] };
    act(() => root.render(view));
    await click("Editar o elegir hora");
    await click("Guardar cambios");
    expect(slotsApi.updateActivity).toHaveBeenCalledWith(
      1,
      7,
      expect.objectContaining({ title: "Soldering", scheduleId: undefined }),
    );
  });

  it("asks which draft goes in the hour pressed", async () => {
    query.data = { ...workspace, activities: [draft(7, "Soldering"), draft(8, "Welding")] };
    act(() => root.render(view));
    await pickHour();
    expect(document.querySelector("#talk-choice")?.textContent).toBe("Soldering");
  });

  it("deletes a draft only after confirming", async () => {
    query.data = { ...workspace, activities: [draft(7, "Soldering")] };
    act(() => root.render(view));
    await chooseFromMenu("Eliminar charla");
    expect(slotsApi.deleteActivity).not.toHaveBeenCalled();
    await act(async () => buttons("Eliminar charla").at(-1)?.click());
    expect(slotsApi.deleteActivity).toHaveBeenCalledWith(1, 7);
  });

  it("opens the company's own talk from its hour", async () => {
    query.data = held(true);
    act(() => root.render(view));
    await act(async () => hours("Tu reserva")[0]?.click());
    expect(document.querySelector<HTMLInputElement>("#talk-title")?.value).toBe("Our talk");
  });

  it("puts hours at the same time side by side and gives a lone one the full width", () => {
    const later = { startsAt: "2030-05-01T12:00:00.000Z", endsAt: "2030-05-01T13:00:00.000Z" };
    query.data = {
      ...workspace,
      slots: [...workspace.slots, { ...workspace.slots[0], id: 13, ...later }],
    };
    act(() => root.render(view));
    expect(hours("Reservar hora").map((block) => block.style.width)).toEqual([
      "calc(50% - 4px)",
      "calc(100% - 4px)",
    ]);
  });

  it("cancels a booking only after confirming", async () => {
    query.data = held(true);
    act(() => root.render(view));
    await chooseFromMenu("Anular reserva");
    expect(slotsApi.release).not.toHaveBeenCalled();
    await act(async () => buttons("Anular reserva").at(-1)?.click());
    expect(slotsApi.release).toHaveBeenCalledWith(1, 12);
  });

  it("names the company the talk is booked for", async () => {
    act(() => root.render(view));
    await pickHour();
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Acme");
  });

  it("shows an hour held by another of the person's companies as theirs, and opens it (H44)", async () => {
    const onCompany = vi.fn();
    await act(async () =>
      root.render(
        <LocaleProvider>
          <SponsorScheduleTab
            company={ACME}
            siblings={[{ id: 2, name: "Globex" }]}
            onCompany={onCompany}
          />
        </LocaleProvider>,
      ),
    );
    expect(hours("Ocupado")).toHaveLength(0);
    const globex = hours("Globex");
    expect(globex).toHaveLength(1);
    await act(async () => globex[0]?.click());
    expect(onCompany).toHaveBeenCalledExactlyOnceWith(2);
  });

  it("waits for the chosen company's hours instead of showing another's", () => {
    query.data = { ...workspace, enterpriseId: 2 };
    act(() => root.render(view));
    expect(hours("Reservar hora")).toHaveLength(0);
  });

  describe("where the hours open (H68)", () => {
    const at = (hour: number) => ({
      startsAt: `2030-05-01T${String(hour).padStart(2, "0")}:00:00.000Z`,
      endsAt: `2030-05-01T${String(hour + 1).padStart(2, "0")}:00:00.000Z`,
    });
    const slot = (id: number, hour: number, claimedBy: { id: number; name: string } | null) => ({
      ...workspace.slots[0],
      id,
      ...at(hour),
      claimedBy,
    });
    const grid = () => container.querySelector<HTMLElement>("[data-time-grid]") as HTMLElement;
    const mine = { id: 1, name: "Acme" };

    it("opens at the company's booked hour, not the day's first", () => {
      query.data = { ...workspace, slots: [slot(1, 9, null), slot(2, 19, mine)] };
      act(() => root.render(view));
      expect(grid().scrollTop).toBeGreaterThan(0);
    });

    it("opens at the first free hour when the company has none booked", () => {
      query.data = {
        ...workspace,
        slots: [slot(1, 9, { id: 2, name: "Globex" }), slot(2, 18, null)],
      };
      act(() => root.render(view));
      expect(grid().scrollTop).toBeGreaterThan(0);
    });

    it("stays at the top when nothing is bookable", () => {
      query.data = {
        ...workspace,
        claimsLeft: 0,
        slots: [slot(1, 9, { id: 2, name: "Globex" }), slot(2, 18, null)],
      };
      act(() => root.render(view));
      expect(grid().scrollTop).toBe(0);
    });

    it("does not move a grid the person scrolled when the hours refresh", () => {
      query.data = { ...workspace, slots: [slot(1, 9, null), slot(2, 19, mine)] };
      act(() => root.render(view));
      grid().scrollTop = 7;
      query.data = {
        ...workspace,
        slots: [slot(1, 9, null), slot(2, 19, mine), slot(3, 14, null)],
      };
      act(() => root.render(view));
      expect(grid().scrollTop).toBe(7);
    });
  });
});
