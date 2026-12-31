import { describe, expect, it } from "vitest";
import { campaignTemplateExample } from "./campaign-template-examples.js";
import { CAMPAIGN_TEMPLATES, campaignFieldProblems } from "./campaign-templates.js";
import { LANGS } from "./locale.js";

describe("campaignTemplateExample (#1420)", () => {
  it.each(Object.values(CAMPAIGN_TEMPLATES))("fills what $id needs, and it fits", (template) => {
    for (const language of LANGS) {
      const example = campaignTemplateExample(template.id, language);
      expect(campaignFieldProblems(template, example)).toEqual([]);
    }
  });

  it("has nothing for a template it does not know", () => {
    expect(campaignTemplateExample("gone", "es")).toEqual({});
  });
});
