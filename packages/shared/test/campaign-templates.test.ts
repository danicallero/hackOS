import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_TEMPLATES,
  campaignCompanyImages,
  campaignFieldProblems,
  campaignImageProblems,
  campaignRevealedFacts,
  campaignTemplate,
  chosenCampaignCompanies,
  takesCampaignCompanies,
} from "../src/campaign-templates.js";

const { notice, sponsor, winners, sample } = CAMPAIGN_TEMPLATES;

describe("campaign template declarations (#1420)", () => {
  it("finds a template by its id and nothing else", () => {
    expect(campaignTemplate("winners")).toBe(winners);
    expect(campaignTemplate("toString")).toBeNull();
    for (const [id, template] of Object.entries(CAMPAIGN_TEMPLATES)) expect(template.id).toBe(id);
  });

  it("says everything that is wrong with the texts at once", () => {
    expect(campaignFieldProblems(notice, { headline: "Aula 3", level: "info" })).toEqual([]);
    expect(
      campaignFieldProblems(notice, { headline: " ", level: "loud", time: "x".repeat(25), no: "" }),
    ).toEqual([
      { name: "no", reason: "unknown" },
      { name: "headline", reason: "missing" },
      { name: "level", reason: "not_allowed", allowed: ["info", "change", "urgent"] },
      { name: "time", reason: "too_long", max: 24 },
    ]);
    expect(campaignFieldProblems(sample, { title: "x".repeat(501) })).toEqual([
      { name: "title", reason: "too_long", max: 500 },
    ]);
  });

  it("takes only a whole number, up to the most the template draws", () => {
    const { countdown } = CAMPAIGN_TEMPLATES;
    const problems = (number: string) =>
      campaignFieldProblems(countdown, { number, after: "días" });
    for (const number of ["1", "80", "999"]) expect(problems(number)).toEqual([]);
    for (const number of ["0", "-3", "03", "1.5", "3 ", "tres", "1000"]) {
      expect(problems(number)).toEqual([{ name: "number", reason: "not_number", max: 999 }]);
    }
  });

  it("asks for the images of the template and no others", () => {
    expect(campaignImageProblems(sponsor, ["logo"])).toEqual([]);
    expect(campaignImageProblems(winners, [])).toEqual([]);
    expect(campaignImageProblems(sponsor, ["photo"])).toEqual([
      { name: "photo", reason: "unknown" },
      { name: "logo", reason: "missing" },
    ]);
  });

  it("fills images that the templates of sponsors take from an author too (#2207)", () => {
    for (const template of [sponsor, CAMPAIGN_TEMPLATES.sponsors]) {
      expect(campaignImageProblems(template, campaignCompanyImages(template))).toEqual([]);
    }
  });

  it("does not let an author give the logos of the collaborators (#2207)", () => {
    const { announcement } = CAMPAIGN_TEMPLATES;
    expect(campaignCompanyImages(announcement)).toHaveLength(12);
    expect(campaignCompanyImages(winners)).toEqual([]);
    expect(campaignImageProblems(announcement, ["collaborator1"])).toEqual([
      { name: "collaborator1", reason: "unknown" },
    ]);
  });

  it("says which companies a piece takes its logos from (#2207)", () => {
    const { sponsors } = CAMPAIGN_TEMPLATES;
    expect(takesCampaignCompanies(winners, { images: {} })).toBe(false);
    expect(takesCampaignCompanies(sponsors, { images: {} })).toBe(true);
    expect(takesCampaignCompanies(sponsors, { images: { logo3: 5 }, companies: [1] })).toBe(false);
    expect(takesCampaignCompanies(sponsor, { images: {} })).toBe(false);
    expect(takesCampaignCompanies(sponsor, { images: {}, companies: [1] })).toBe(true);

    const companies = [
      { enterpriseId: 3, kind: "sponsor" as const, isPublic: true },
      { enterpriseId: 1, kind: "sponsor" as const, isPublic: true },
      { enterpriseId: 2, kind: "collaborator" as const, isPublic: true },
      { enterpriseId: 4, kind: "sponsor" as const, isPublic: false },
    ];
    const ids = (template: typeof sponsor | typeof sponsors, chosen?: number[]) =>
      chosenCampaignCompanies(template, chosen, companies).map(({ enterpriseId }) => enterpriseId);
    expect(ids(sponsors)).toEqual([3, 1]);
    expect(ids(sponsors, [1, 2, 9])).toEqual([1]);
    expect(ids(sponsors, [1, 4])).toEqual([1, 4]);
    expect(ids(sponsor, [2])).toEqual([2]);
    expect(ids(sponsors, [])).toEqual([]);
  });

  it("knows what a piece tells the public", () => {
    expect(campaignRevealedFacts(notice, { headline: "Aula 3" })).toEqual([]);
    expect(campaignRevealedFacts(winners, { members: " " })).toEqual(["winners"]);
    expect(campaignRevealedFacts(winners, { members: "Ana" })).toEqual(["winners", "member-names"]);
  });
});
