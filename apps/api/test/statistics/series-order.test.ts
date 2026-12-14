import { describe, expect, it } from "vitest";

/** Merged time series keep numeric buckets in numeric order (H27). */
describe("compareSeriesKeys", () => {
  it("orders numeric keys by value, not text", async () => {
    const { compareSeriesKeys } = await import("../../src/modules/statistics/service.js");
    expect(["10", "9", "2"].sort(compareSeriesKeys)).toEqual(["2", "9", "10"]);
  });

  it("orders non-numeric keys as text", async () => {
    const { compareSeriesKeys } = await import("../../src/modules/statistics/service.js");
    expect(["2026-02-01", "2026-01-31"].sort(compareSeriesKeys)).toEqual([
      "2026-01-31",
      "2026-02-01",
    ]);
  });
});
