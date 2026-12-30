import { CAMPAIGN_FORMAT_IDS, CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { describe, expect, it } from "vitest";
import { type CallLayout, callLayout, callTemplate } from "../src/templates/call.js";
import { casesOf, composeWith, widest } from "./pieces.js";
import {
  expectApart,
  expectEscaped,
  expectFits,
  fontSize,
  unloadedWeights,
} from "./scene-checks.js";

const fields = {
  headline: "Buscamos <mentores>",
  lead: "Vive o HackUDC desde dentro & bota unha man.",
  fact1: "500+",
  fact1Label: "participantes",
  fact2: "36h",
  fact2Label: "de hacking",
  fact3: "100%",
  fact3Label: "open source",
  edition: "5ª edición",
  infoLabel: "Apúntate en:",
  cta: "hackudc.com/mentores",
};
const longest = {
  headline: "Buscamos voluntariado para todo o evento",
  lead: "Axúdanos coa acollida, as comidas e as quendas da noite, e vive o hackathon desde dentro connosco!!!",
  fact1: "26-28/02",
  fact1Label: "Facultade Informátic",
  fact2: "120 h/m²",
  fact2Label: "persoas voluntarias!",
  fact3: "4 horas!",
  fact3Label: "por quenda, a máximo",
  edition: "Quinta edición",
  infoLabel: "Coñece máis cousas aquí:",
  cta: "hackudc.gpul.org/voluntar",
};
const only = { headline: "Join us" };
const CASES = casesOf({
  "usual texts": fields,
  "longest texts": longest,
  "widest letters": widest(callTemplate),
  "only the headline": only,
  "a figure and a label of another fact": { ...only, fact1: "36h", fact2Label: "sponsors" },
  "no facts": { ...fields, fact1: "", fact2: "", fact3: "" },
});

const blocks = ({ masthead, headline, lead, facts, pill }: CallLayout) => ({
  masthead: masthead.box,
  headline,
  ...(lead && { lead }),
  ...Object.fromEntries(facts.map(({ box }, index) => [`fact${index}`, box])),
  ...(pill && { pill }),
});

// #1420: a call for people with three facts.
describe("call template", () => {
  it.each(CASES)("keeps the blocks of $name apart and in the safe zone with $text", ({
    format,
    input,
  }) => {
    const layout = callLayout(format, input);
    expectApart({ ...blocks(layout) }, layout.safe);
    const { emilia, safe, buildingTop, isWide, pill } = layout;
    expect(emilia.top).toBeGreaterThanOrEqual(safe.top - 1);
    if (!isWide && pill) expect(pill.top + pill.height).toBeLessThanOrEqual(buildingTop);
  });

  it.each(CASES)("fits every text of $name in its block with $text", ({ format, input }) => {
    const { headline, lead, facts } = callLayout(format, input);
    expectFits("arvoBold", headline.fitted, 3);
    if (lead) expectFits("interSemibold", lead.fitted);
    for (const { figure, label } of facts) {
      expectFits("arvoBold", figure, 1);
      expectFits("interSemibold", label, 2);
    }
  });

  it.each(CAMPAIGN_FORMAT_IDS)("sets no text of %s under 20 px, not even the longest", (id) => {
    const { scale } = callLayout(CAMPAIGN_FORMATS[id], longest);
    const { html } = composeWith(callTemplate, longest, CAMPAIGN_FORMATS[id]);
    for (const text of ["headline", "lead", "fact1", "fact1-label", "info-label", "cta"]) {
      expect(fontSize(html, text) * scale, text).toBeGreaterThanOrEqual(20);
    }
    expect(fontSize(html, "edition") * scale).toBeGreaterThanOrEqual(16);
  });

  it("draws only what it is given", () => {
    const { html } = composeWith(callTemplate, only);
    for (const id of ["lead", "pill", "edition", "fact1"]) expect(html).not.toContain(`id="${id}"`);
  });

  it("escapes every field and asks only for loaded font weights", () => {
    const { html } = composeWith(callTemplate, fields);
    expectEscaped(html, ["Buscamos &lt;mentores&gt;", "dentro &amp; bota"]);
    expect(unloadedWeights(html)).toEqual([]);
  });
});
