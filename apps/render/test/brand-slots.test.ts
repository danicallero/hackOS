import { brandSlot } from "@hackos/shared/brand";
import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormatId,
} from "@hackos/shared/campaign-render";
import { campaignBrandSlots } from "@hackos/shared/campaign-template-brand";
import { describe, expect, it } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import { TEMPLATES } from "../src/templates/index.js";
import type { CampaignTemplate } from "../src/templates/template.js";
import { widest } from "./pieces.js";
import { standInFiles } from "./stand-in-art.js";

const PHOTO: BrandAsset = {
  source: { from: "input", name: "photo", path: "/photo.png", type: "png" },
  ...{ width: 1200, height: 800 },
};

/** Something a field takes: its first value, a number, or a short text. */
function anyValue({ fieldValues, fieldMaxNumber }: CampaignTemplate, name: string): string {
  return fieldValues?.[name]?.[0] ?? (fieldMaxNumber?.[name] ? "12" : "Ola");
}

type Fields = Record<string, string>;

/** With only what is required, with one more field each time, with every value and with it all. */
function fieldCases(template: CampaignTemplate): Fields[] {
  const { requiredFields, optionalFields, fieldValues = {} } = template;
  const filled = (names: readonly string[]): Fields =>
    Object.fromEntries(names.map((name) => [name, anyValue(template, name)]));
  const least = filled(requiredFields);
  const levels = template.companies?.levelsField;
  const all = {
    ...filled([...requiredFields, ...optionalFields]),
    ...(levels && { [levels]: "1,2,2,2,2,2,3,3,3,3,3,3" }),
  };
  return [
    ...[least, all, { ...all, ...widest(template) }],
    ...optionalFields.map((name) => ({ ...least, ...filled([name]) })),
    ...Object.entries(fieldValues).flatMap(([name, values]) =>
      values.map((value) => ({ ...least, [name]: value })),
    ),
  ];
}

function imageCases({ requiredImages = [], optionalImages = [] }: CampaignTemplate) {
  return [requiredImages, [...requiredImages, ...optionalImages]];
}

function drawn(
  template: CampaignTemplate,
  formatId: CampaignFormatId,
  fields: Fields,
  names: readonly string[],
): string[] {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", files: standInFiles("/brand") });
  template.compose({
    ...{ formatId, format: CAMPAIGN_FORMATS[formatId], locale: "gl", fields, brand },
    images: Object.fromEntries(names.map((name) => [name, PHOTO])),
  });
  return brand.sources().flatMap((source) => /^brand:(.*)$/.exec(source)?.[1] ?? []);
}

const unique = (slots: string[]) => [...new Set(slots)].sort();
/** What `design` draws is in the piece and not in the template (`design.test.ts`). */
const TEMPLATE_IDS = [...TEMPLATES.keys()].filter((id) => !["brand-sheet", "design"].includes(id));

// #2138: the API sends only these, so a template that draws another would never render.
describe("the slots each template says it draws", () => {
  it.each(
    TEMPLATE_IDS.flatMap((id) => CAMPAIGN_FORMAT_IDS.map((format) => [id, format] as const)),
  )("are the ones of %s in %s", (id, format) => {
    const template = TEMPLATES.get(id) as CampaignTemplate;
    const all = { said: [] as string[], drawn: [] as string[] };
    for (const fields of fieldCases(template)) {
      for (const images of imageCases(template)) {
        const said = campaignBrandSlots(id, { format, fields, images });
        const used = drawn(template, format, fields, images);
        expect(said).toEqual(expect.arrayContaining(used));
        all.said.push(...said);
        all.drawn.push(...used);
      }
    }
    expect(unique(all.said)).toEqual(unique(all.drawn));
  });

  it("are every one for the brand sheet", () => {
    const sheet = TEMPLATES.get("brand-sheet") as CampaignTemplate;
    const said = campaignBrandSlots("brand-sheet", { format: "screen", fields: {}, images: [] });
    expect(said.every((slot) => brandSlot(slot))).toBe(true);
    expect(said).toEqual(expect.arrayContaining(drawn(sheet, "screen", {}, [])));
  });
});
