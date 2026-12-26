import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n";
import type { SponsorProgrammeData } from "@/lib/sponsor-slots";
import { query } from "./live-query-mock";
import { SponsorProgramme } from "./sponsor-programme";

const slotsApi = vi.hoisted(() => ({
  assignAsStaff: vi.fn(),
  assignmentOptions: vi.fn(),
  createActivity: vi.fn(),
  updateActivity: vi.fn(),
}));
const session = vi.hoisted(() => ({ held: ["schedule:manage"] }));

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/lib/session", () => ({
  useMe: () => null,
  useSessionContext: () => ({
    can: (cap: string) => session.held.includes(cap),
    canAny: (...caps: string[]) => caps.some((cap) => session.held.includes(cap)),
  }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/sponsor-logistics" }));
vi.mock("@/lib/sponsor-slots", () => ({ sponsorSlotsApi: slotsApi }));
vi.mock("@/hooks/use-live-query", () => import("./live-query-mock"));
vi.mock("@/hooks/use-live-reload", () => import("./live-query-mock"));

const text = {
  description: null,
  primaryLanguage: "en" as const,
  titleI18n: {},
  descriptionI18n: {},
};
const hour = (id: number, from: string, to: string) => ({
  id,
  startsAt: `2030-05-01T${from}:00.000Z`,
  endsAt: `2030-05-01T${to}:00.000Z`,
  location: "Room 1",
});
const talk = (id: number, scheduleId: number | null, title: string) => ({
  ...text,
  id,
  scheduleId,
  title,
  type: "talk",
  guestSpeakers: ["Grace Guest"],
  speakers: [],
});
const data: SponsorProgrammeData = {
  references: [],
  companies: [],
  slots: [
    {
      ...hour(10, "10:00", "11:00"),
      claimedBy: { id: 1, name: "Acme" },
      content: { ...text, title: "Rust at scale", type: "talk", activityId: 7 },
    },
    {
      ...hour(11, "11:00", "12:00"),
      claimedBy: { id: 2, name: "Globex" },
      content: { ...text, title: "Open talk", type: "talk", activityId: null },
    },
    {
      ...hour(12, "12:00", "13:00"),
      claimedBy: null,
      content: { ...text, title: "Open talk", type: "talk", activityId: null },
    },
  ],
  activities: [
    { ...talk(7, 10, "Rust at scale"), enterprise: { id: 1, name: "Acme" } },
    { ...talk(8, null, "Soldering"), enterprise: { id: 3, name: "Initech" } },
  ],
};

const editable: SponsorProgrammeData = {
  ...data,
  companies: [
    {
      id: 1,
      name: "Acme",
      representatives: [{ userId: 5, name: "Ada Rep" }],
      claimsLeft: null,
      talksLeft: 1,
    },
    { id: 2, name: "Globex", representatives: [], claimsLeft: null, talksLeft: 1 },
    {
      id: 3,
      name: "Initech",
      representatives: [{ userId: 6, name: "Joan Rep" }],
      claimsLeft: null,
      talksLeft: 1,
    },
  ],
};

describe("SponsorProgramme (H68, H69)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    HTMLElement.prototype.scrollIntoView = vi.fn();
    container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
    session.held = ["schedule:manage"];
    query.data = data;
    query.instructions = null;
    query.refetch.mockReset();
    for (const method of [slotsApi.assignAsStaff, slotsApi.createActivity, slotsApi.updateActivity])
      method.mockReset().mockResolvedValue({ id: 1 });
    slotsApi.assignmentOptions.mockReset().mockResolvedValue({
      emptyContent: null,
      companies: [
        {
          id: 1,
          name: "Acme",
          activities: [
            {
              id: 7,
              title: "Rust at scale",
              scheduleId: 10,
              content: talk(7, 10, "Rust at scale"),
            },
          ],
        },
      ],
    });
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = () =>
    act(async () =>
      root.render(
        <LocaleProvider>
          <SponsorProgramme nav={null} />
        </LocaleProvider>,
      ),
    );
  const hours = () => [
    ...container.querySelectorAll<HTMLElement>("[data-calendar-track] [aria-label]"),
  ];
  const click = (name: string) =>
    act(async () =>
      [...document.querySelectorAll("button")]
        .filter((b) => b.textContent === name)
        .at(-1)
        ?.click(),
    );

  it("offers the instructions editor to sponsor managers only", async () => {
    query.instructions = {
      body: {
        en: "One talk per company",
        es: "Una charla por empresa",
        gl: "Unha charla por empresa",
      },
      shared: false,
    };
    const gear = () => container.querySelector('[aria-label="Ajustes de página"]');
    await render();
    expect(gear()).toBeNull();
    session.held = ["sponsors:manage"];
    await render();
    expect(gear()).not.toBeNull();
    expect(container.textContent).toContain("Una charla por empresa");
  });

  it("names the company of every hour and talk, and what is missing", async () => {
    await render();
    expect(hours().map((block) => block.getAttribute("aria-label"))).toEqual([
      expect.stringContaining("Acme, Rust at scale"),
      expect.stringContaining("Globex, Falta la charla"),
      expect.stringContaining("Libre"),
    ]);
    const talks = [...container.querySelectorAll("li")].map((li) => li.textContent);
    expect(talks).toHaveLength(3);
    expect(talks[0]).toContain("Grace Guest");
    expect(talks[1]).toContain("Falta la charla");
    expect(talks[2]).toMatch(/Soldering.*Initech.*Sin hora/);
  });

  it("names the consequence before taking an hour from its company, then frees it", async () => {
    await render();
    await act(async () => hours()[0]?.click());
    const company = document.querySelector<HTMLButtonElement>("#schedule-slot-company");
    expect(company?.textContent).toBe("Acme");
    await act(async () => {
      company?.focus();
      company?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    const free = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (option) => option.textContent === "Hueco libre",
    );
    await act(async () => {
      free?.focus();
      free?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(document.body.textContent).toContain("Otra empresa podrá reservarlo");
    expect(document.querySelectorAll('[role="alertdialog"]')).toHaveLength(0);
    await click("Liberar hueco");
    expect(slotsApi.assignAsStaff).toHaveBeenCalledWith(10, {
      enterpriseId: null,
      activityId: null,
    });
    expect(query.refetch).toHaveBeenCalled();
  });

  const choose = async (field: string, option: string) => {
    const enter = () => new KeyboardEvent("keydown", { key: "Enter", bubbles: true });
    const trigger = document.querySelector<HTMLButtonElement>(field);
    await act(async () => {
      trigger?.focus();
      trigger?.dispatchEvent(enter());
    });
    const item = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((node) =>
      node.textContent?.includes(option),
    );
    await act(async () => {
      item?.focus();
      item?.dispatchEvent(enter());
    });
  };
  const typeTitle = (value: string) =>
    act(async () => {
      const title = document.querySelector<HTMLInputElement>("#talk-title");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(title, value);
      title?.dispatchEvent(new Event("input", { bubbles: true }));
    });

  it("puts the talks before the hours", async () => {
    await render();
    expect([...container.querySelectorAll("h2")].map((h) => h.textContent)).toEqual([
      "Charlas",
      "Reservar",
    ]);
  });

  it("only reads the talks without the capability that governs them", async () => {
    await render();
    expect(container.querySelectorAll("li button")).toHaveLength(0);
    expect(container.textContent).not.toContain("Nueva charla");
  });

  it("does not let a sponsor manager who does not assign hours press them", async () => {
    session.held = ["sponsors:manage"];
    query.data = editable;
    await render();
    expect(hours()).toHaveLength(3);
    expect(container.querySelectorAll("[data-calendar-track] button")).toHaveLength(0);
  });

  it("edits a company's draft and gives it an hour in the company's own panel", async () => {
    query.data = editable;
    await render();
    await click("Editar o elegir hora");
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Initech");
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Joan Rep");
    await choose("#talk-hour", "Room 1");
    await click("Reservar hora");
    expect(slotsApi.updateActivity).toHaveBeenCalledWith(
      3,
      8,
      expect.objectContaining({ title: "Soldering", scheduleId: 12 }),
    );
  });

  it("creates a draft for the chosen company, which it asks for", async () => {
    query.data = editable;
    await render();
    await click("Nueva charla");
    await typeTitle("Written for them");
    await click("Guardar borrador");
    expect(slotsApi.createActivity).not.toHaveBeenCalled();
    expect(document.querySelector("#talk-company-error")).not.toBeNull();
    await choose("#talk-company", "Globex");
    expect(document.querySelector<HTMLInputElement>("#talk-title")?.value).toBe("Written for them");
    await click("Guardar borrador");
    expect(slotsApi.createActivity).toHaveBeenCalledWith(2, {
      title: "Written for them",
      description: null,
      type: "talk",
      guestSpeakers: [],
      speakerUserIds: [],
      scheduleId: undefined,
      titleLanguage: "es",
    });
  });
});
