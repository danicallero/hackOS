import { afterEach, describe, expect, it, vi } from "vitest";
import { logisticsApi } from "./logistics";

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
