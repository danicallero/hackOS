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
    get: async (path: string) => {
      if (mocks.fail) throw mocks.fail;
      return mocks.feeds[path] ?? { items: [], applications: [] };
    },
  },
}));
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ language: mocks.language, t: (key: string) => key }),
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ me: null, status: "unauthenticated" }),
}));
vi.mock("@/hooks/use-now", () => ({ useNow: () => Date.parse("2027-02-20T12:00:00Z") }));
vi.mock("@/components/layout/public-top-bar", () => ({
  PublicTopBar: () => null,
  syncPublicHeaderHeight: () => {},
}));

import { ApiError } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { PublicPage } from "./public-page";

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
