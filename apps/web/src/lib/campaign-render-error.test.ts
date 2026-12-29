import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { campaignRenderErrorText } from "./campaign-render-error";
import type { Translate } from "./i18n";

const t: Translate = (key, values = {}) => [key, ...Object.values(values)].join(" ");
const text = (details: Record<string, unknown>) =>
  campaignRenderErrorText(new ApiError(409, "conflict", "Refused", details), t, "fallback");

describe("campaignRenderErrorText (#2207)", () => {
  it("names the companies whose logo cannot be drawn", () => {
    const companies = [
      { id: 1, name: "Acme", reason: "missing" },
      { id: 2, name: "Nimbora", reason: "unreadable" },
    ];
    expect(text({ code: "campaign_company_logo", companies })).toBe(
      "campaignCompanyLogo Acme, Nimbora",
    );
  });

  it("says how many companies fit", () => {
    expect(text({ code: "campaign_company_limit", limit: 12 })).toBe("campaignCompanyLimit 12");
  });
});
