import { CAMPAIGN_FORMAT_IDS, CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import { gesturesEnd } from "../src/blocks/flat-emilia.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { greetingLayout, greetingTemplate } from "../src/templates/greeting.js";
import { overlap } from "./layout-checks.js";
import { casesOf, composeWith, widest } from "./pieces.js";
import {
  expectApart,
  expectEscaped,
  expectFits,
  fontSize,
  unloadedWeights,
} from "./scene-checks.js";

const DRAWINGS = greetingTemplate.fieldValues?.drawing ?? [];
const fields = {
  headline: "Feliz <2027>!",
  lead: "Este ano toca hackathon & vémonos en febreiro.",
  drawing: "newYear",
  edition: "5ª edición",
};
const longest = {
  headline: "Grazas por facer posible esta 5ª edición",
  lead: "Foron tres días de código, café e pouco sono, e xa temos ganas de volver vervos o próximo febreiro!!",
  edition: "Quinta edición",
};
const CASES = casesOf({
  "usual texts": fields,
  "longest texts": longest,
  "widest letters": widest(greetingTemplate),
  "only the headline": { headline: "Boas festas!" },
});

// #1420: a greeting with a flat Emilia.
describe("greeting template", () => {
  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text", ({
    format,
    input,
  }) => {
    const { masthead, headline, lead, emilia, safe } = greetingLayout(format, input);
    expectApart({ masthead: masthead.box, headline, ...(lead && { lead }) }, safe);
    for (const words of [masthead.box, headline, lead]) {
      if (words) expect(overlap(emilia, words)).toBe(false);
    }
    expectFits("arvoBold", headline.fitted, 4);
    if (lead) expectFits("interSemibold", lead.fitted);
  });

  it.each(CAMPAIGN_FORMAT_IDS)("leaves Emilia large in %s with the longest texts", (id) => {
    const { emilia, safe, isWide } = greetingLayout(CAMPAIGN_FORMATS[id], longest);
    expect(emilia.height).toBeGreaterThan(safe.height * (isWide ? 0.6 : 0.3));
  });

  it.each(CAMPAIGN_FORMAT_IDS)("sets no text of %s under 20 px, not even the longest", (id) => {
    const { scale } = greetingLayout(CAMPAIGN_FORMATS[id], longest);
    const { html } = composeWith(greetingTemplate, longest, CAMPAIGN_FORMATS[id]);
    for (const text of ["headline", "lead"]) {
      expect(fontSize(html, text) * scale, text).toBeGreaterThanOrEqual(20);
    }
  });

  it.each(DRAWINGS)("ends the gesture of %s before the still and the exit", (drawing) => {
    const end = gesturesEnd(HACKUDC_2027, [{ id: "emilia", name: drawing, start: 0.9 }]);
    expect(end).toBeLessThanOrEqual(greetingTemplate.stillAtSeconds);
    const { html } = composeWith(greetingTemplate, { ...fields, drawing });
    expect(html).toMatch(/#emilia \.[a-z-]+ \{ transform-origin/);
  });

  it("keeps the galleries faint behind the words once they have come in", () => {
    const { html } = composeWith(greetingTemplate, fields);
    expect(html).toContain('[id^="gallery-"] { filter: opacity(0.12); }');
  });

  it("starts from the New Year scene without a drawing", () => {
    const { drawing: _, ...rest } = fields;
    expect(composeWith(greetingTemplate, rest).html).toBe(
      composeWith(greetingTemplate, fields).html,
    );
  });

  it("escapes every field and asks only for loaded font weights", () => {
    const { html } = composeWith(greetingTemplate, fields);
    expectEscaped(html, ["Feliz &lt;2027&gt;!", "hackathon &amp; vémonos"]);
    expect(unloadedWeights(html)).toEqual([]);
  });
});
