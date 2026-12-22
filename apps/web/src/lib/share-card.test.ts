// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import { getShareCard, shareLanguage, shareMetadata } from "./share-card";
import { SHARE_NEXT_HEADER, SHARE_PATH_HEADER, SHARE_VIEW_HEADER } from "./share-headers";

const request = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  headers: {} as Record<string, string>,
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (request.cookie ? { value: request.cookie } : undefined),
  }),
  headers: async () => ({ get: (name: string) => request.headers[name] ?? null }),
}));

const event = {
  name: "Test Hack 2030",
  timezone: "Europe/Madrid",
  eventStartsAt: "2030-03-01T16:00:00Z",
  eventEndsAt: "2030-03-03T16:00:00Z",
  venueName: "Test venue",
};
const form = { name: "Participants", close_at: "2030-02-07T22:59:00Z", template: [] };
const challenges = {
  items: [
    { id: 4, title: { es: "Reto azul", en: "Blue challenge" }, enterprise: { name: "Acme" } },
  ],
};

function answer(record: unknown = form) {
  return vi.spyOn(api, "get").mockImplementation(async (path: string) => {
    if (path === "/api/public/event") return event;
    if (record instanceof Error) throw record;
    return record;
  });
}

beforeEach(() => {
  request.cookie = undefined;
  request.headers = {};
  vi.restoreAllMocks();
});

describe("share card (H11, H45)", () => {
  it("previews an open form with its name and deadline", async () => {
    answer();
    const { card } = await getShareCard("en", { kind: "form", id: 3 });
    expect(card).toEqual({
      event: "Test Hack 2030",
      headline: "Participants",
      detail: "Applications open until 7 February",
    });
  });

  it.each([403, 404])("previews a record the public gets %i for as its section", async (status) => {
    answer(new ApiError(status, "NOPE", "hidden"));
    const { card, available } = await getShareCard("es", { kind: "project", id: 3 });
    expect(card.headline).toBe("Galería de proyectos");
    expect(available).toBe(true);
  });

  it("names a published challenge and who sets it", async () => {
    answer(challenges);
    const { card } = await getShareCard("en", { kind: "challenge", id: 4 });
    expect(card).toMatchObject({ headline: "Blue challenge", detail: "Acme" });
  });

  it("leads the event's own card with its dates and venue, titled by name", async () => {
    answer();
    const { card } = await getShareCard("es", { kind: "home" });
    expect(card.headline).toContain("marzo");
    expect(card.detail).toBe("Test venue");
    const metadata = await shareMetadata({ kind: "home" });
    expect(metadata.openGraph?.title).toBe("Test Hack 2030");
    expect(metadata.description).toContain("Test venue");
  });

  it("degrades to the product card, uncacheable, when the API fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(api, "get").mockRejectedValue(new ApiError(500, "INTERNAL", "boom"));
    const { card, available } = await getShareCard("es", { kind: "home" });
    expect(card.headline).toBe("hackOS");
    expect(available).toBe(false);
  });

  it("describes the link being requested", async () => {
    answer();
    request.headers = {
      [SHARE_PATH_HEADER]: "/signup",
      [SHARE_NEXT_HEADER]: "/my-applications/3",
    };
    const metadata = await shareMetadata();
    expect(metadata.openGraph?.title).toBe("Test Hack 2030: Participants");
    expect(metadata.twitter?.title).toBe("Test Hack 2030: Participants");
  });

  it("names the design-system section a link opens, or lists them all", async () => {
    request.headers = {
      [SHARE_PATH_HEADER]: "/design-system",
      [SHARE_VIEW_HEADER]: "illustrations",
    };
    const section = await shareMetadata();
    expect(section.openGraph?.title).toBe("hackOS: Ilustraciones");
    expect(section.description).toBe("Sistema de diseño");
    request.headers = { [SHARE_PATH_HEADER]: "/design-system" };
    const index = await shareMetadata();
    expect(index.openGraph?.title).toBe("hackOS: Sistema de diseño");
    expect(index.description).toContain("Fundamentos, Acciones");
  });

  it("changes the image URL when the card changes", async () => {
    const image = async () => {
      const { openGraph } = await shareMetadata({ kind: "form", id: 3 });
      return (openGraph?.images as { url: string }[])[0]?.url;
    };
    answer();
    const before = await image();
    answer({ ...form, name: "Mentors" });
    const after = await image();
    expect(before).toMatch(/^\/og\?lang=es&to=form-3&v=[0-9a-f]{10}$/);
    expect(after).not.toBe(before);
  });

  it("follows the preference cookie, then the browser, then Spanish", async () => {
    expect(await shareLanguage()).toBe("es");
    request.headers = { "accept-language": "fr-FR, gl;q=0.9" };
    expect(await shareLanguage()).toBe("gl");
    request.cookie = "en";
    expect(await shareLanguage()).toBe("en");
  });
});
