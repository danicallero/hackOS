import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  language: "en",
  feeds: {} as Record<string, unknown>,
  fail: null as Error | null,
}));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: {
    get: async (path: string, options?: { query?: { winnersOnly?: boolean } }) => {
      if (mocks.fail) throw mocks.fail;
      if (options?.query?.winnersOnly) path += "?winnersOnly";
      if (mocks.feeds[path] instanceof Error) throw mocks.feeds[path];
      return mocks.feeds[path] ?? { items: [], applications: [] };
    },
  },
}));
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({
    language: mocks.language,
    t: (key: string, vars?: { challenge?: string }) =>
      vars?.challenge ? `${key}(${vars.challenge})` : key,
  }),
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ me: null, status: "unauthenticated" }),
}));
vi.mock("@/hooks/use-now", () => ({ useNow: () => Date.parse("2027-02-20T12:00:00Z") }));
vi.mock("@/components/layout/public-top-bar", () => ({
  PublicTopBar: () => null,
  syncPublicHeaderHeight: () => {},
}));

import { PublicPage } from "@/components/public/public-page";
import { ApiError } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const event = {
  name: "Test event",
  tagline: null,
  timezone: "Europe/Madrid",
  eventStartsAt: "2027-02-26T16:00:00Z",
  eventEndsAt: "2027-02-28T16:00:00Z",
  hackingStartsAt: "2027-02-26T20:00:00Z",
  hackingEndsAt: "2027-02-28T08:00:00Z",
  showStartCountdown: false,
  judgingStartsAt: null,
  judgingEndsAt: null,
  venueName: "Main campus",
};
const activity = {
  id: 7,
  title: "Cena",
  description: null,
  location: null,
  type: "meal",
  startsAt: "2027-02-26T20:00:00Z",
  endsAt: "2027-02-26T21:00:00Z",
  primaryLanguage: "es",
  titleI18n: { en: "Dinner" },
  descriptionI18n: {},
};
const form = (id: number) => ({ id, name: `Form ${id}`, granted_role_name: null, close_at: null });

describe("public landing (H49)", () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    resetServerStateForTests();
    mocks.fail = null;
    mocks.language = "en";
    mocks.feeds = { "/api/public/event": event };
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  const render = () => act(async () => root.render(<PublicPage />));
  const headings = () => [...container.querySelectorAll("h2")].map((h) => h.textContent);
  const links = () => [...container.querySelectorAll("main a")].map((a) => a.getAttribute("href"));

  it("says when and where, and leaves out what is not published", async () => {
    await render();
    const facts = container.querySelector("dl")?.textContent;
    expect(facts).toMatch(/26\s*–\s*28 February 2027/);
    expect(facts).toContain("Main campus");
    expect(container.textContent).not.toContain("36:00:00");
    expect(headings()).toEqual([]);
    expect(links()).toEqual([]);
  });

  it.each([
    ["gl", "Fai algo grande"],
    ["es", "Build something great"],
  ])("shows the %s tagline, or the fallback text without one", async (language, expected) => {
    mocks.language = language;
    mocks.feeds["/api/public/event"] = {
      ...event,
      tagline: "Build something great",
      taglineI18n: { en: "Build something great", es: "", gl: "Fai algo grande" },
    };
    await render();
    expect(container.querySelector("h1 + p")?.textContent).toBe(expected);
  });

  it("takes a single open form straight from the hero", async () => {
    mocks.feeds["/api/public/applications"] = {
      applications: [{ ...form(4), close_at: "2027-02-21T12:00:00Z" }],
    };
    await render();
    expect(links()).toEqual([expect.stringContaining(encodeURIComponent("/my-applications/4"))]);
    expect(container.querySelector("dl")?.textContent).toContain("21 Feb 2027");
    expect(headings()).toEqual([]);
  });

  it("lists the forms when there is a choice", async () => {
    mocks.feeds["/api/public/applications"] = { applications: [form(4), form(5)] };
    await render();
    expect(headings()).toEqual(["openApplications"]);
  });

  it("gives the forms the place of the schedule, which stays one link away", async () => {
    mocks.feeds["/api/public/activities"] = { items: [activity] };
    await render();
    expect(headings()).toEqual(["publicSchedule"]);
    await act(async () => root.unmount());
    resetServerStateForTests();
    mocks.feeds["/api/public/applications"] = { applications: [form(4), form(5)] };
    root = createRoot(container);
    await render();
    expect(headings()).toEqual(["openApplications"]);
    expect(links()).toContain("/timetable");
  });

  it("links the gallery only once it is open to the public", async () => {
    const gallery = { ...event, projectGalleryAudience: "public" };
    mocks.feeds["/api/public/event"] = {
      ...gallery,
      projectGalleryOpensAt: "2027-02-21T00:00:00Z",
    };
    await render();
    expect(links()).not.toContain("/gallery");
    await act(async () => root.unmount());
    resetServerStateForTests();
    mocks.feeds["/api/public/event"] = {
      ...gallery,
      projectGalleryOpensAt: "2027-02-19T00:00:00Z",
    };
    root = createRoot(container);
    await render();
    expect(links()).toContain("/gallery");
  });

  describe("projects (H18, H60)", () => {
    const open = {
      ...event,
      projectGalleryAudience: "public",
      projectGalleryOpensAt: "2027-02-19T00:00:00Z",
    };
    const project = (id: number, winners: unknown[] = []) => ({
      id,
      name: `Project ${id}`,
      description: "Summary",
      challenges: [],
      winners,
    });
    const winner = project(9, [{ challengeId: 1, rank: 1, challengeTitle: "Best AI" }]);

    it("shows published winners first and links to the rest", async () => {
      mocks.feeds["/api/public/event"] = open;
      mocks.feeds["/api/public/projects"] = { items: [project(1), project(2)], total: 12 };
      mocks.feeds["/api/public/projects?winnersOnly"] = { items: [winner], total: 1 };
      await render();
      expect(headings()).toEqual(["projects"]);
      expect(links()).toContain("/gallery/9");
      expect(links()).not.toContain("/gallery/1");
      expect(container.querySelector("#projects")?.textContent).toContain(
        "projectWinnerOf(Best AI)",
      );
      expect(container.querySelector('#projects a[href="/gallery"]')).not.toBeNull();
    });

    it("shows gallery projects until there are winners", async () => {
      mocks.feeds["/api/public/event"] = open;
      mocks.feeds["/api/public/projects"] = { items: [project(1)], total: 1 };
      await render();
      expect(links()).toContain("/gallery/1");
      expect(container.querySelector('#projects a[href="/gallery"]')).toBeNull();
    });

    it("asks for nothing while the gallery is closed, and leaves out an empty one", async () => {
      mocks.feeds["/api/public/projects"] = { items: [project(1)], total: 1 };
      await render();
      expect(headings()).toEqual([]);
      await act(async () => root.unmount());
      resetServerStateForTests();
      mocks.feeds["/api/public/event"] = open;
      mocks.feeds["/api/public/projects"] = { items: [], total: 0 };
      root = createRoot(container);
      await render();
      expect(headings()).toEqual([]);
    });

    it("keeps the rest of the page when they fail to load, and retries", async () => {
      mocks.feeds["/api/public/event"] = open;
      mocks.feeds["/api/public/projects"] = new ApiError(503, "unavailable", "down");
      await render();
      expect(container.querySelector("h1")?.textContent).toBe("Test event");
      mocks.feeds["/api/public/projects"] = { items: [project(1)], total: 1 };
      await act(async () =>
        container.querySelector<HTMLButtonElement>('#projects [role="alert"] button')?.click(),
      );
      expect(links()).toContain("/gallery/1");
    });
  });

  it("shows the schedule and announcements in the viewer's language", async () => {
    mocks.feeds["/api/public/activities"] = { items: [activity] };
    mocks.feeds["/api/announcements/public"] = {
      items: [
        {
          id: 1,
          title: "Aviso",
          body: "Texto",
          translations: { en: { title: "Notice", body: "Text" } },
          screenPlacement: "embedded",
        },
      ],
    };
    await render();
    expect(container.textContent).toContain("Dinner");
    expect(container.textContent).not.toContain("Cena");
    expect(container.textContent).toContain("Notice");
    expect(container.textContent).not.toContain("Aviso");
  });

  it("offers Retry only for a failure that retrying can fix (R038)", async () => {
    mocks.fail = new ApiError(503, "unavailable", "down");
    await render();
    expect(container.querySelector('[role="alert"] button')).not.toBeNull();
    mocks.fail = null;
    await act(async () =>
      container.querySelector<HTMLButtonElement>('[role="alert"] button')?.click(),
    );
    expect(container.querySelector("h1")?.textContent).toBe("Test event");
  });
});
