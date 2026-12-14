import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerStateForTests } from "@/lib/server-state";

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: React.ComponentProps<"a">) => <a {...props}>{children}</a>,
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-event-source", () => ({ useEventSource: () => ({ connected: true }) }));
vi.mock("@/lib/session", () => ({ useMe: () => ({ id: 2 }) }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/api-error-text", () => ({ apiErrorText: (error: Error) => error.message }));
vi.mock("@/lib/api", () => ({
  ApiError: class extends Error {
    constructor(
      readonly status: number,
      message: string,
    ) {
      super(message);
    }
  },
  isNotFoundError: () => false,
  api: { get: mocks.get },
}));
vi.mock("@/components/common/user-avatar", () => ({ UserAvatar: () => null }));

import { ApiError } from "@/lib/api";
import { AttendancePanel } from "./attendance-panel";
import { type AskedPerson, askedActivities } from "./rsvp-sheet";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const item = (activityId: number, answer: "yes" | "no" | "unsure" | null) => ({
  activityId,
  name: `a${activityId}`,
  date: `2027-01-0${activityId}T12:00:00Z`,
  startsAt: `2027-01-0${activityId}T12:00:00Z`,
  isMeal: true,
  answer,
});
const SPONSOR = { id: 1, name: "Sponsor" };
const MENTOR = { id: 2, name: "Mentor" };
const ACME = { id: 10, name: "Acme" };

const people: AskedPerson[] = [
  {
    userId: 1,
    name: "Ada",
    surname: null,
    roles: [SPONSOR],
    enterprises: [ACME],
    items: [item(2, "yes"), item(1, "unsure")],
  },
  {
    userId: 2,
    name: "Bea",
    surname: null,
    roles: [],
    kind: "staff",
    enterprises: [],
    items: [item(2, null)],
  },
  {
    userId: 3,
    name: "José",
    surname: "Núñez",
    roles: [MENTOR],
    enterprises: [],
    items: [item(2, "no")],
  },
];

const diets = {
  withNotes: 2,
  byIntolerance: [
    { id: 5, label: { en: "Gluten" }, n: 2 },
    { id: 6, label: { en: "Vegan" }, n: 1 },
    { id: 7, label: { en: "Halal" }, n: 0 },
  ],
  entries: [
    {
      userId: 1,
      name: "Ada",
      surname: null,
      roles: [SPONSOR],
      enterprises: [ACME],
      intolerances: [{ id: 5, label: { en: "Gluten" } }],
      notes: "No traces",
    },
    {
      userId: 3,
      name: "José",
      surname: "Núñez",
      roles: [MENTOR],
      enterprises: [],
      intolerances: [
        { id: 5, label: { en: "Gluten" } },
        { id: 6, label: { en: "Vegan" } },
      ],
      notes: null,
    },
    {
      userId: 4,
      name: "Kai",
      surname: null,
      roles: [MENTOR],
      enterprises: [],
      intolerances: [],
      notes: "Kiwi",
    },
  ],
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/sponsor-logistics?tab=rsvp");
  resetServerStateForTests();
  mocks.get.mockReset();
  mocks.get.mockImplementation(async (path: string) => {
    if (path === "/api/logistics/dietary") return { ...diets, total: diets.entries.length };
    if (path === "/api/logistics/rsvps/people") return { people, total: people.length };
    return {
      members: people.map(({ roles: _roles, enterprises: _enterprises, ...member }) => member),
    };
  });
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const mount = async (props: React.ComponentProps<typeof AttendancePanel>) => {
  await act(async () => root.render(<AttendancePanel {...props} />));
  await act(async () => undefined);
};
const click = async (target: Element | null | undefined) => {
  if (!target) throw new Error("nothing to click");
  await act(async () => userEvent.setup().click(target));
};
const choose = async (category: string, option: string) => {
  await click(container.querySelector('[aria-label="filtersLabel"]'));
  const find = (text: string) =>
    [...document.querySelectorAll('[role^="menuitem"]')].find((el) =>
      el.textContent?.startsWith(text),
    );
  await click(find(category));
  await click(find(option));
  await act(async () => userEvent.setup().keyboard("{Escape}"));
};
const names = () =>
  [...container.querySelectorAll('tbody [scope="row"]')].map(
    (cell) => cell.querySelector(".break-words")?.textContent,
  );
const tile = (label: string) =>
  [...container.querySelectorAll<HTMLButtonElement>("button[aria-pressed]")].find((button) =>
    button.textContent?.startsWith(label),
  );
const listed = () =>
  [...container.querySelectorAll("tbody tr")].map(
    (row) => row.querySelector(".font-semibold")?.textContent,
  );

describe("everyone's RSVPs (H43, H55)", () => {
  it("totals each activity by state, in time order", () => {
    expect(askedActivities(people).map((row) => [row.item.activityId, row.totals])).toEqual([
      [1, { yes: 0, no: 0, unsure: 1, unanswered: 0 }],
      [2, { yes: 1, no: 1, unsure: 0, unanswered: 1 }],
    ]);
  });

  it("shows people of every role with their role and company, read-only", async () => {
    await mount({ views: ["rsvp"], scope: "all" });
    expect(names()).toEqual(["Bea", "Ada", "José Núñez"]);
    const rows = [...container.querySelectorAll("tbody tr")].map((row) => row.textContent);
    expect(rows[0]).toContain("rsvpKindStaff");
    expect(rows[0]).toContain("sponsorRsvpNotAsked");
    expect(rows[1]).toContain("Sponsor, Acme");
    expect(container.querySelector("table button, table select")).toBeNull();
    expect(container.querySelector('[role="tab"]')).toBeNull();
  });

  it.each([
    ["colRole", "Mentor", ["José Núñez"]],
    ["colRole", "rsvpKindStaff", ["Bea"]],
    ["colEnterprise", "Acme", ["Ada"]],
    ["rsvpAnswerFilter", "rsvpNo", ["José Núñez"]],
  ])("filters by %s", async (category, option, expected) => {
    await mount({ views: ["rsvp"], scope: "all" });
    await choose(category, option);
    expect(names()).toEqual(expected);
  });

  it("searches without case or accents, and clears an empty result", async () => {
    await mount({ views: ["rsvp"], scope: "all" });
    const search = container.querySelector<HTMLInputElement>('input[type="search"]');
    await act(async () => userEvent.setup().type(search as HTMLInputElement, "JOSE nunez"));
    expect(names()).toEqual(["José Núñez"]);
    await act(async () => userEvent.setup().type(search as HTMLInputElement, "x"));
    expect(container.textContent).toContain("noFilteredResults");
    await click(
      [...container.querySelectorAll("button")].find((b) => b.textContent === "clearFilters"),
    );
    expect(names()).toHaveLength(3);
  });

  it("opens on the company a link names", async () => {
    await mount({ views: ["rsvp"], scope: "all", companyId: 10 });
    expect(names()).toEqual(["Ada"]);
  });

  it("pages a long list but totals everyone", async () => {
    const many = Array.from({ length: 60 }, (_, index) => ({
      ...(people[2] as AskedPerson),
      userId: 100 + index,
    }));
    mocks.get.mockResolvedValue({ people: many, total: many.length });
    await mount({ views: ["rsvp"], scope: "all" });
    expect(names()).toHaveLength(50);
    expect(container.querySelector("thead")?.textContent).toContain("rsvpNo 60");
    await click([...container.querySelectorAll("button")].find((b) => b.textContent === "next"));
    expect(names()).toHaveLength(10);
  });

  it("offers Retry only for a failure that retrying can fix", async () => {
    const fail = (status: number) =>
      mocks.get.mockRejectedValue(
        new (ApiError as unknown as new (status: number, message: string) => Error)(status, "why"),
      );
    fail(403);
    await mount({ views: ["rsvp"], scope: "all" });
    expect(container.textContent).toContain("why");
    expect(container.textContent).not.toContain("retry");
    act(() => root.unmount());
    root = createRoot(container);
    resetServerStateForTests();
    fail(503);
    await mount({ views: ["rsvp"], scope: "all" });
    expect(container.textContent).toContain("retry");
  });
});

describe("a representative's company (H43, H55)", () => {
  it("shows only the sheet, the viewer first with the only link, and never asks for diets", async () => {
    await mount({ views: ["rsvp"], scope: { enterpriseId: 7 } });
    expect(names()).toEqual(["Bea", "Ada", "José Núñez"]);
    expect(container.querySelector('input, button, [role="tab"]')).toBeNull();
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(mocks.get.mock.calls.map(([path]) => path)).toEqual(["/api/enterprises/7/rsvps"]);
  });
});

describe("diets (H27)", () => {
  it("counts each diet, and a tile filters the people below", async () => {
    await mount({ views: ["diets"] });
    expect(tile("Gluten")?.textContent).toBe("Gluten2");
    expect(tile("dietaryWithNotes")?.textContent).toBe("dietaryWithNotes2");
    expect(tile("Halal")).toBeUndefined();
    expect(container.textContent).toContain("dietaryNobody");
    await click(tile("Vegan"));
    expect(tile("Vegan")?.getAttribute("aria-pressed")).toBe("true");
    expect(listed()).toEqual(["José Núñez"]);
    expect(tile("Gluten")?.textContent).toBe("Gluten2");
    await click(tile("Vegan"));
    expect(listed()).toEqual(["Ada", "José Núñez", "Kai"]);
  });

  it("recounts the tiles under the role filter without moving them", async () => {
    await mount({ views: ["diets"] });
    const order = () =>
      [...container.querySelectorAll("button[aria-pressed]")].map((b) =>
        b.textContent?.replace(/\d+$/, ""),
      );
    const before = order();
    await choose("colRole", "Sponsor");
    expect(tile("Gluten")?.textContent).toBe("Gluten1");
    expect(tile("Vegan")?.disabled).toBe(true);
    expect(order()).toEqual(before);
    expect(listed()).toEqual(["Ada"]);
  });

  it("keeps the search and people filters, and the toolbar, when changing view", async () => {
    await mount({ views: ["rsvp", "diets"], scope: "all" });
    expect(mocks.get).not.toHaveBeenCalledWith("/api/logistics/dietary", expect.anything());
    await choose("colEnterprise", "Acme");
    const search = container.querySelector('input[type="search"]');
    await click([...container.querySelectorAll('[role="tab"]')][1]);
    await act(async () => undefined);
    expect(container.querySelector('input[type="search"]')).toBe(search);
    expect(listed()).toEqual(["Ada"]);
    expect(window.location.search).toBe("?tab=rsvp&view=diets");
  });
});
