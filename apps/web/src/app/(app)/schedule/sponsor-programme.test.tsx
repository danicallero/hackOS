import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider } from "@/lib/i18n";
import type { SponsorProgrammeData } from "@/lib/sponsor-slots";
import { query } from "./live-query-mock";
import { SponsorProgramme } from "./sponsor-programme";

const slotsApi = vi.hoisted(() => ({ assignAsStaff: vi.fn(), assignmentOptions: vi.fn() }));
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
    slotsApi.assignAsStaff.mockReset().mockResolvedValue({ id: 1 });
    slotsApi.assignmentOptions.mockReset().mockResolvedValue({
      emptyContent: null,
      companies: [
        { id: 1, name: "Acme", activities: [{ id: 7, title: "Rust at scale", scheduleId: 10 }] },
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
    await click("Liberar");
    expect(slotsApi.assignAsStaff).toHaveBeenCalledWith(10, {
      enterpriseId: null,
      activityId: null,
    });
    expect(query.refetch).toHaveBeenCalled();
  });

  it("only shows the hours to a sponsor manager who does not manage the schedule", async () => {
    session.held = ["sponsors:manage"];
    await render();
    expect(hours()).toHaveLength(3);
    // The instructions editor is the only control; the hours themselves are not actionable.
    expect(container.querySelectorAll("button, a")).toHaveLength(1);
  });
});
