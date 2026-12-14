import "./env.js";
import { describe, expect, it } from "vitest";
import { createUser, useTestApp } from "../helpers.js";
import { createApplication, createResponse } from "./fixtures.js";

/** H27: a limited role receives only the panels it was granted. */

useTestApp();

async function statsFor(allowed?: string[]) {
  const { applicationStats } = await import("../../src/modules/applications/stats.js");
  const applicationId = await createApplication();
  const user = await createUser({ emailVerified: true });
  await createResponse(user, applicationId, { status: "confirmed" });
  return applicationStats(
    applicationId,
    "motivation",
    allowed ? new Set(allowed) : undefined,
    "submitted",
  );
}

const OVERVIEW_KEYS = ["overview", "counts_by_status", "draft_count", "time_to_confirm_hours"];

describe("application statistics panel filtering", () => {
  it("returns every panel when no restriction applies", async () => {
    const result = await statsFor();
    expect(Object.keys(result)).toEqual(
      expect.arrayContaining([
        ...OVERVIEW_KEYS,
        "shirt_sizes_confirmed",
        "food_intolerances_confirmed",
        "time_series",
        "field_histogram",
        "field_distributions",
      ]),
    );
  });

  it("drops everything when no panel is allowed", async () => {
    const result = await statsFor([]);
    for (const key of [
      ...OVERVIEW_KEYS,
      "shirt_sizes_confirmed",
      "food_intolerances_confirmed",
      "time_series",
      "field_histogram",
    ]) {
      expect(result).not.toHaveProperty(key);
    }
    expect(result.field_distributions).toEqual([]);
  });

  it("keeps only the allowed overview, shirt, series and field panels", async () => {
    const result = await statsFor([
      "overview",
      "shirt-sizes",
      "applications-by-hour",
      "field:motivation",
    ]);
    expect(Object.keys(result.time_series as object)).toEqual(["submissions_by_hour_of_day"]);
    expect(result).toHaveProperty("overview");
    expect(result).toHaveProperty("shirt_sizes_confirmed");
    expect(result).not.toHaveProperty("food_intolerances_confirmed");
    expect(result).toHaveProperty("field_histogram");
  });

  it("keeps food intolerances alone when only that panel is allowed", async () => {
    const result = await statsFor(["food-intolerances"]);
    expect(result).toHaveProperty("food_intolerances_confirmed");
    expect(result).not.toHaveProperty("shirt_sizes_confirmed");
    expect(result).not.toHaveProperty("overview");
  });
});
