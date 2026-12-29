import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { campaignRenderErrorText } from "./campaign-render-error";
import type { Translate } from "./i18n";

const t: Translate = (key, values = {}) => [key, ...Object.values(values)].join(" ");
const text = (details: Record<string, unknown>) =>
  campaignRenderErrorText(new ApiError(409, "conflict", "Refused", details), t, "fallback");

describe("campaignRenderErrorText (#2207)", () => {
  it("names the collaborators whose logo cannot be drawn", () => {
    const collaborators = [
      { id: 1, name: "Acme", reason: "missing" },
      { id: 2, name: "Nimbora", reason: "unreadable" },
    ];
    expect(text({ code: "campaign_collaborator_logo", collaborators })).toBe(
      "campaignCollaboratorLogo Acme, Nimbora",
    );
  });

  it("says how many collaborators fit", () => {
    expect(text({ code: "campaign_collaborator_limit", limit: 12 })).toBe(
      "campaignCollaboratorLimit 12",
    );
  });
});
