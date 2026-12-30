import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { campaignRenderErrorText } from "./campaign-render-error";
import type { Translate } from "./i18n";

const t: Translate = (key, values = {}) => [key, ...Object.values(values)].join(" ");
const text = (details: Record<string, unknown>) =>
  campaignRenderErrorText(new ApiError(409, "conflict", "Refused", details), t, "fallback");

describe("campaignRenderErrorText (#2207)", () => {
  it.each([
    ["missing", "campaignCompanyLogo Acme, Nimbora"],
    ["unreadable", "campaignCompanyLogoUnreadable Acme, Nimbora"],
  ])("names the companies whose logo is %s", (reason, expected) => {
    const companies = [
      { id: 1, name: "Acme", reason },
      { id: 2, name: "Nimbora", reason },
    ];
    expect(text({ code: "campaign_company_logo", companies })).toBe(expected);
  });

  it("says how many companies fit", () => {
    expect(text({ code: "campaign_company_limit", limit: 12 })).toBe("campaignCompanyLimit 12");
  });
});
