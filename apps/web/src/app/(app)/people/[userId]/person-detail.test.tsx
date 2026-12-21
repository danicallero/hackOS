import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import type { DirectoryEntry } from "@/lib/directory";
import { API_URL } from "@/lib/env";
import { resetServerStateForTests } from "@/lib/server-state";

const env = vi.hoisted(() => ({ eventSource: vi.fn() }));

vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => true }));
vi.mock("@/lib/session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/session")>()),
  useSessionContext: () => ({ status: "authenticated" }),
}));
vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  ApiError: class ApiError extends Error {
    constructor(
      public status: number,
      public code: string,
      message: string,
    ) {
      super(message);
    }
  },
  isNotFoundError: (err: unknown) => (err as { status?: number } | null)?.status === 404,
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/people/42",
  useRouter: () => ({ back: vi.fn() }),
}));
vi.mock("@/hooks/use-event-source", () => ({
  useEventSource: (...args: unknown[]) => {
    env.eventSource(...args);
    return { connected: true };
  },
}));
const t = (key: string) => key;
vi.mock("@/lib/i18n", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "es" }),
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function entry(overrides: Partial<DirectoryEntry> = {}): DirectoryEntry {
  return {
    userId: 42,
    displayName: "Ana P.",
    photoUrl: null,
    headline: null,
    bio: null,
    locationNote: null,
    socials: [],
    cvUrl: null,
    projects: [],
    challenges: [],
    ...overrides,
  };
}

const get = vi.mocked(api.get);
let person: DirectoryEntry | Error;
let helper: unknown;
let diaryItems: unknown[];
let container: HTMLDivElement;
let root: Root;

async function render(userId = 42, companyId?: number) {
  const { PersonDetail } = await import("./person-detail");
  await act(async () => {
    root.render(<PersonDetail userId={userId} companyId={companyId} />);
  });
}

beforeEach(() => {
  env.eventSource.mockReset();
  resetServerStateForTests();
  person = entry();
  helper = null;
  diaryItems = [];
  get.mockReset();
  get.mockImplementation(((path: string) => {
    if (path === "/api/public/challenges") {
      return Promise.resolve({ items: [{ id: 7, title: { en: "Best hack", es: "Mejor hack" } }] });
    }
    if (path === "/api/me/diary") return Promise.resolve({ items: diaryItems });
    if (path.startsWith("/api/helpdesk/helpers/")) {
      return helper
        ? Promise.resolve(helper)
        : Promise.reject(new ApiError(404, "not_found", "Helper not found"));
    }
    return person instanceof Error ? Promise.reject(person) : Promise.resolve(person);
  }) as typeof api.get);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("PersonDetail (#934, #935)", () => {
  it("shows everything the person made public", async () => {
    person = entry({
      headline: "Backend and data",
      bio: "Rust and maps.\nAsk me about PostGIS.",
      locationNote: "Floor 1, table 12",
      socials: [
        { kind: "linkedin", url: "https://www.linkedin.com/in/ana/" },
        { kind: "website", url: "https://ana.dev/" },
      ],
      cvUrl: "/api/directory/42/cv",
      projects: [{ kind: "project", id: 3, name: "Rías Baixas Tracker" }],
      challenges: [{ id: 7, name: "Best hack" }],
    });
    await render();

    expect(get).toHaveBeenCalledWith("/api/directory/42", expect.anything());
    expect(container.querySelector("h1")?.textContent).toBe("Ana P.");
    expect(container.querySelector('[data-slot="avatar"]')?.className).toContain("size-24");
    const text = container.textContent ?? "";
    expect(text).toContain("Backend and data");
    expect(text).toContain("Rust and maps.\nAsk me about PostGIS.");
    expect(text).toContain("Floor 1, table 12");
    expect(text).toContain("Rías Baixas Tracker");
    expect(text).toContain("Mejor hack");
    expect(text).toContain("linkedin.com/in/ana");
    expect(text).toContain("ana.dev");
    const about = [...container.querySelectorAll("section")].find(
      (section) => section.querySelector("h2")?.textContent === "profileAbout",
    );
    expect(about?.querySelector('a[href="https://ana.dev/"]')).not.toBeNull();
    // The CV opens in the in-app viewer, not as a link to a new tab.
    expect(container.querySelector("a[href$='/cv']")).toBeNull();
    const fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal("fetch", fetchMock);
    const viewCv = [...container.querySelectorAll("button")].find(
      (b) => b.textContent === "viewCv",
    );
    await act(async () => viewCv?.click());
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/api/directory/42/cv`,
      expect.objectContaining({ credentials: "include" }),
    );
    expect(document.querySelector("[role=dialog]")?.textContent).toContain("cvViewerTitle");
    vi.unstubAllGlobals();
    expect(container.querySelector("a[href='/people']")?.getAttribute("title")).toBe("diary");
    expect(env.eventSource).toHaveBeenCalledWith(
      "domain:directory",
      expect.objectContaining({ events: ["domain.changed"] }),
    );
  });

  it("offers the diary favorite for a saved person and toggles it", async () => {
    diaryItems = [
      {
        id: 9,
        kind: "person",
        starred: false,
        note: null,
        createdAt: "2026-11-01T00:00:00Z",
        updatedAt: "2026-11-01T00:00:00Z",
        person: person as DirectoryEntry,
        sponsor: null,
      },
    ];
    vi.mocked(api.patch).mockResolvedValue({ ...(diaryItems[0] as object), starred: true });
    await render();
    const star = container.querySelector<HTMLButtonElement>("button[aria-pressed]");
    expect(star?.getAttribute("aria-pressed")).toBe("false");
    await act(async () => star?.click());
    expect(api.patch).toHaveBeenCalledWith("/api/me/diary/9", { starred: true });
    expect(container.querySelector("button[aria-pressed]")?.getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("returns to the originating company, including missing profiles", async () => {
    person = entry({ enterprises: [{ id: 7, name: "GPUL", logoUrl: null }] });
    await render(42, 7);
    expect(container.querySelector("a[href='/companies/7']")?.getAttribute("title")).toBe("GPUL");
    expect(container.querySelector("a[href='/people']")).toBeNull();
    person = new ApiError(404, "not_found", "Person not found");
    await render(43, 7);
    expect(container.querySelector("a[href='/companies/7']")).not.toBeNull();
  });

  it("is a record: the name and the headline on the title row (H48)", async () => {
    person = entry({ photoUrl: "/api/users/42/photo?v=record-test", headline: "Builds sensors" });
    await render();
    const header = container.querySelector("header");
    expect(header?.querySelector("h1")?.textContent).toBe("Ana P.");
    expect(header?.textContent).toContain("Builds sensors");
  });

  it("lists all entries together under Projects", async () => {
    person = entry({
      projects: [
        { kind: "project", id: 3, name: "Rías Baixas Tracker" },
        { kind: "project", id: 4, name: "Rover" },
        { kind: "workGroup", id: 5, name: "Side quest" },
      ],
    });
    await render();
    const text = container.textContent ?? "";
    for (const name of ["Rías Baixas Tracker", "Rover", "Side quest", "publicProfileProjects"]) {
      expect(text).toContain(name);
    }
    expect(text).not.toContain("publicProfileWorkGroup");
  });

  it("omits empty sections and the CV action", async () => {
    await render();
    expect(container.querySelector("dl")).toBeNull();
    expect(container.textContent).not.toContain("viewCv");
  });

  it("treats a hidden or missing person as not found", async () => {
    person = new ApiError(404, "not_found", "Person not found");
    await render();
    expect(container.querySelector("h1")?.textContent).toBe("personNotFound");
    expect(container.querySelector("a[href='/people']")).not.toBeNull();
  });

  it("reads a published helper without a scan (H63)", async () => {
    person = new ApiError(404, "not_found", "Person not found");
    helper = {
      profile: entry({ displayName: "Helper H." }),
      topics: [{ id: 1, name: "Rust" }],
      challenges: [],
      availability: [],
      visibleRoleName: "Mentor",
      present: false,
    };
    await render();
    expect(container.querySelector("h1")?.textContent).toBe("Helper H.");
    expect(container.textContent).toContain("Mentor");
    expect(container.textContent).toContain("helpScheduleEmpty");
  });

  it("groups each project's challenges under it and shows three talks (H18, H48)", async () => {
    person = entry({
      projects: [{ kind: "project", id: 3, name: "Rover", challengeIds: [7] }],
      challenges: [{ id: 7, name: "Best hack" }],
      activities: [1, 2, 3, 4].map((id) => ({
        id,
        title: `Talk ${id}`,
        startsAt: `2026-11-0${id}T10:00:00Z`,
        endsAt: `2026-11-0${id}T11:00:00Z`,
        location: null,
      })),
    });
    await render();
    expect(container.querySelectorAll("a[href^='/timetable?activity=']")).toHaveLength(3);
    const toggle = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "listSeeAll",
    );
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
    await act(async () => toggle?.click());
    expect(container.querySelectorAll("a[href^='/timetable?activity=']")).toHaveLength(4);
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    expect(toggle?.textContent).toBe("showLess");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    expect(container.querySelector("a[href='/gallery/3']")?.parentElement?.textContent).toContain(
      "Mejor hack",
    );
  });

  it("keeps a failed load in place with a retry", async () => {
    person = new ApiError(500, "internal", "Server down");
    await render();
    expect(container.querySelector("[data-page-state]")?.textContent).toContain("apiErrorServer");
    person = entry({ displayName: "Back again" });
    const retry = [...container.querySelectorAll("button")].find((b) => b.textContent === "retry");
    await act(async () => retry?.click());
    expect(container.querySelector("h1")?.textContent).toBe("Back again");
  });
});

describe("shared helper identity (H63)", () => {
  it("puts company with logo before knowledge and shows presence as the record's state", async () => {
    const { PersonProfile } = await import("./person-detail");
    const renderProfile = (present: boolean) =>
      root.render(
        <PersonProfile
          entry={entry({
            helpTopics: [{ id: 1, name: "Angular" }],
            enterprises: [{ id: 7, name: "QA Corp", logoUrl: "/api/enterprises/7/logo" }],
          })}
          context="Support team"
          visibleRole="Mentor"
          present={present}
        />,
      );
    await act(async () => renderProfile(true));
    // The role is a property of the person, not part of the title row.
    expect(container.querySelector("header")?.textContent).not.toContain("Mentor");
    expect(container.querySelector("aside dl")?.textContent).toContain("colRoleMentor");
    expect(container.querySelector('img[src$="/api/enterprises/7/logo"]')).not.toBeNull();
    // The company opens its page, as everywhere else the profile is shown.
    expect(container.querySelector('a[href="/companies/7"]')?.textContent).toContain("QA Corp");
    expect([...container.querySelectorAll("section > h2")].map((el) => el.textContent)).toEqual([
      "helpDeskCompany",
      "helpDeskCategory",
    ]);
    expect(container.querySelector("header")?.textContent).toContain("helpDeskPresent");
    await act(async () => renderProfile(false));
    expect(container.textContent).not.toContain("helpDeskPresent");
    expect(container.textContent).not.toContain("helpDeskOutside");
  });
});
