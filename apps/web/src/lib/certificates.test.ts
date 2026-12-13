import { afterEach, describe, expect, it, vi } from "vitest";
import {
  certificatesApi,
  certificateTypesApi,
  defaultParticipantStatus,
  type ParticipantPage,
} from "./certificates";

function stubFetch(body: unknown) {
  const fetchMock = vi.fn().mockResolvedValue({
    status: 200,
    ok: true,
    text: async () => JSON.stringify(body),
    headers: new Headers(),
  });
  vi.stubGlobal("fetch", fetchMock);
  return () => new URL(String(fetchMock.mock.calls[0]?.[0]), "http://localhost");
}

afterEach(() => vi.unstubAllGlobals());

describe("certificatesApi.participants", () => {
  it("asks for one page with the filters and the first sort key", async () => {
    const url = stubFetch({ items: [], total: 0, counts: {}, universities: [] });
    await certificatesApi.participants({
      q: "ada",
      universityId: 7,
      status: "review",
      sort: [
        { id: "measured", dir: "desc" },
        { id: "name", dir: "asc" },
      ],
      limit: 25,
      offset: 50,
    });
    const params = url().searchParams;
    expect(url().pathname).toBe("/api/certificates/participants");
    expect(Object.fromEntries(params)).toEqual({
      q: "ada",
      universityId: "7",
      status: "review",
      sort: "measured",
      dir: "desc",
      limit: "25",
      offset: "50",
    });
  });

  it("leaves out an empty search and no sort", async () => {
    const url = stubFetch({ items: [], total: 0, counts: {}, universities: [] });
    await certificatesApi.participants({ q: "", status: "all", sort: [], limit: 25, offset: 0 });
    expect([...url().searchParams.keys()].sort()).toEqual(["limit", "offset", "status"]);
  });
});

describe("certificateTypesApi.issued", () => {
  it("sends only the filters that narrow the register", async () => {
    const url = stubFetch({ items: [], total: 0 });
    await certificateTypesApi.issued({
      q: "talk",
      status: "valid",
      guestsOnly: true,
      sort: [{ id: "recipient", dir: "asc" }],
      limit: 15,
      offset: 15,
    });
    expect(Object.fromEntries(url().searchParams)).toEqual({
      q: "talk",
      status: "valid",
      guestsOnly: "true",
      sort: "recipient",
      dir: "asc",
      limit: "15",
      offset: "15",
    });
  });

  it("omits the default status and recipient scope", async () => {
    const url = stubFetch({ items: [], total: 0 });
    await certificateTypesApi.issued({
      status: "all",
      guestsOnly: false,
      sort: [],
      limit: 15,
      offset: 0,
    });
    expect([...url().searchParams.keys()].sort()).toEqual(["limit", "offset"]);
  });
});

describe("defaultParticipantStatus", () => {
  const counts = (review: number): ParticipantPage["counts"] => ({
    review,
    approved: 0,
    participated: 0,
    all: 0,
  });

  it("opens the review queue while reviews wait, the people otherwise", () => {
    expect(defaultParticipantStatus(counts(3))).toBe("review");
    expect(defaultParticipantStatus(counts(0))).toBe("participated");
    expect(defaultParticipantStatus(undefined)).toBe("review");
  });
});
