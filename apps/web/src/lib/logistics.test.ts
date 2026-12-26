import { afterEach, describe, expect, it, vi } from "vitest";
import type { Translate } from "./i18n";
import { logisticsApi, personName } from "./logistics";

describe("logisticsApi.publicSchedule", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("omits credentials so a staff session cookie never widens the projection", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      text: async () => JSON.stringify({ items: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await logisticsApi.publicSchedule();

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ credentials: "omit" }),
    );
  });
});

describe("logisticsApi.viewerSchedule (H59)", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("sends the session so the API can return the viewer's allowed audiences", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      text: async () => JSON.stringify({ items: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);
    await logisticsApi.viewerSchedule();
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ credentials: "include" }),
    );
  });
});

it("names an account without a name in the reader's language", () => {
  const t = ((key: string, params?: { id: number }) => `${key}:${params?.id ?? ""}`) as Translate;
  expect(personName({ name: "Ada", surname: "Lovelace" }, t)).toBe("Ada Lovelace");
  expect(personName({ name: null, surname: null, userId: 12 }, t)).toBe("userNumberFallback:12");
  expect(personName({ name: null, surname: null }, t)).toBe("unknownPerson:");
});
