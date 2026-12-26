import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_TEMPLATES,
  campaignFieldProblems,
  campaignImageProblems,
  campaignRevealedFacts,
  campaignTemplate,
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

  it("asks for the images of the template and no others", () => {
    expect(campaignImageProblems(sponsor, ["logo"])).toEqual([]);
    expect(campaignImageProblems(winners, [])).toEqual([]);
    expect(campaignImageProblems(sponsor, ["photo"])).toEqual([
      { name: "photo", reason: "unknown" },
      { name: "logo", reason: "missing" },
    ]);
  });

  it("knows what a piece tells the public", () => {
    expect(campaignRevealedFacts(notice, { headline: "Aula 3" })).toEqual([]);
    expect(campaignRevealedFacts(winners, { members: " " })).toEqual(["winners"]);
    expect(campaignRevealedFacts(winners, { members: "Ana" })).toEqual(["winners", "member-names"]);
  });
});
