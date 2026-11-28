import { describe, expect, it } from "vitest";
import { defaultStatsChartType, sanitizeStatsLayout } from "./stats-layout";

describe("statistics layout", () => {
  it("drops removed panels and gives new panels sensible default sizes", () => {
    expect(
      sanitizeStatsLayout(
        {
          order: ["retired", "shirt-sizes", "missing", "retired"],
          hidden: ["retired", "missing"],
          charts: { retired: "pie", "shirt-sizes": "pie", missing: "line" },
          sections: [
            { id: "main", title: "Main", panelKeys: ["retired", "shirt-sizes", "missing"] },
            { id: "invalid", title: 42, panelKeys: ["overview"] },
          ],
          sizes: { retired: { width: 2, height: 2 } },
        },
        ["overview", "shirt-sizes"],
      ),
    ).toEqual({
      order: ["shirt-sizes", "overview"],
      hidden: [],
      charts: { "shirt-sizes": "pie" },
      sections: [{ id: "main", title: "Main", panelKeys: ["shirt-sizes"] }],
      sizes: {
        overview: { width: 2, height: 1 },
        "shirt-sizes": { width: 1, height: 1 },
      },
      tones: {},
      overviewOrder: [
        "submitted",
        "review",
        "waitlist",
        "places",
        "accepted",
        "confirmed",
        "rejected",
        "rate",
        "declined",
        "expired",
        "available",
        "time",
      ],
    });
  });

  it("preserves a valid overview KPI order and appends newly introduced KPIs", () => {
    expect(
      sanitizeStatsLayout({ overviewOrder: ["time", "confirmed", "missing", "time"] }, ["overview"])
        .overviewOrder,
    ).toEqual([
      "time",
      "confirmed",
      "submitted",
      "review",
      "waitlist",
      "places",
      "accepted",
      "rejected",
      "rate",
      "declined",
      "expired",
      "available",
    ]);
  });

  it("keeps valid panel and KPI tones while dropping obsolete color preferences", () => {
    expect(
      sanitizeStatsLayout(
        {
          tones: {
            overview: "info",
            "overview:kpi:confirmed": "success",
            "missing:kpi:value": "danger",
            "shirt-sizes": "purple",
          },
        },
        ["overview", "shirt-sizes"],
      ).tones,
    ).toEqual({ overview: "info", "overview:kpi:confirmed": "success" });
  });

  it("chooses an appropriate chart default for each data shape", () => {
    expect(defaultStatsChartType("applications-over-time")).toBe("line");
    expect(defaultStatsChartType("field:consent", "checkbox")).toBe("pie");
    expect(defaultStatsChartType("field:home", "city")).toBe("globe");
    expect(defaultStatsChartType("shirt-sizes")).toBe("bar");
  });
});
