import { CAMPAIGN_FORMATS, type CampaignFormat } from "@hackos/shared/campaign-render";
import type { Language } from "@hackos/shared/locale";
import type { Sheet } from "../src/blocks/sheet.js";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { type BrandAsset, BrandStage } from "../src/brand/library.js";
import { activitySheet } from "../src/templates/activity.js";
import { callSheet } from "../src/templates/call.js";
import { countdownSheet } from "../src/templates/countdown.js";
import { greetingSheet } from "../src/templates/greeting.js";
import { TEMPLATES } from "../src/templates/index.js";
import { informationSheet } from "../src/templates/information.js";
import { mealSheet } from "../src/templates/meal.js";
import { noticeSheet } from "../src/templates/notice.js";
import { photoSheet } from "../src/templates/photo.js";
import { placesLeftSheet } from "../src/templates/places-left.js";
import { scheduleSheet } from "../src/templates/schedule.js";
import { sponsorSheet } from "../src/templates/sponsor.js";
import { sponsorsSheet } from "../src/templates/sponsors.js";
import { statisticsSheet } from "../src/templates/statistics.js";
import type { CampaignTemplate, TemplateInput } from "../src/templates/template.js";
import { winnersSheet } from "../src/templates/winners.js";
import { widest } from "./pieces.js";
import { standInFiles } from "./stand-in-art.js";

/** The templates of one flat color, by id. The poster, the wall and `design` are not among them. */
export const SHEETS: Record<string, (input: TemplateInput) => Sheet> = {
  activity: activitySheet,
  call: callSheet,
  countdown: countdownSheet,
  greeting: greetingSheet,
  information: informationSheet,
  meal: mealSheet,
  notice: noticeSheet,
  photo: photoSheet,
  schedule: scheduleSheet,
  "places-left": placesLeftSheet,
  sponsor: sponsorSheet,
  sponsors: sponsorsSheet,
  statistics: statisticsSheet,
  winners: winnersSheet,
};

export const templateOf = (id: string) => TEMPLATES.get(id) as CampaignTemplate;

const image = (name: string, width: number, height: number): BrandAsset => ({
  ...{ source: { from: "input", name, path: `/${name}.png`, type: "png" }, width, height },
});
const SIZES = [
  [970, 220],
  [400, 400],
  [300, 520],
] as const;

export const imagesOf = (names: readonly string[]) =>
  Object.fromEntries(
    names.map((name, index) => {
      const [width, height] = SIZES[index % SIZES.length] ?? SIZES[0];
      return [name, image(name, width, height)];
    }),
  );

const SPOKEN =
  "Presentación dos proxectos gañadores e entrega de premios ás persoas que participaron no hackathon máis grande";

/** Real words up to the longest each field takes. */
const spoken = ({ fieldMaxLength = {} }: CampaignTemplate) =>
  Object.fromEntries(
    Object.entries(fieldMaxLength).map(([name, max]) => [name, SPOKEN.slice(0, max).trim()]),
  );

const chosen = ({ fieldValues = {} }: CampaignTemplate, at: number) =>
  Object.fromEntries(
    Object.entries(fieldValues).map(([name, values]) => [name, values.at(at) ?? ""]),
  );
const largest = ({ fieldMaxNumber = {} }: CampaignTemplate) =>
  Object.fromEntries(Object.entries(fieldMaxNumber).map(([name, max]) => [name, `${max}`]));

export interface SheetCase {
  fields: Record<string, string>;
  images: Record<string, BrandAsset>;
}

export function casesOf(id: string): Record<string, SheetCase> {
  const template = templateOf(id);
  const { sampleFields = {}, requiredFields, requiredImages = [], optionalImages = [] } = template;
  const few = imagesOf(requiredImages);
  const all = imagesOf([...requiredImages, ...optionalImages]);
  const long = { ...spoken(template), ...largest(template) };
  const least = Object.fromEntries(
    requiredFields.map((name) => [name, sampleFields[name] ?? "info"]),
  );
  const values = Object.entries(template.fieldValues ?? {}).flatMap(([name, options]) =>
    options.map((value): [string, SheetCase] => [
      `${name} ${value}`,
      { fields: { ...sampleFields, [name]: value }, images: few },
    ]),
  );
  const levels = template.companies?.levelsField;
  const leveled = (given: string): SheetCase => ({
    fields: { ...sampleFields, [levels ?? ""]: given },
    images: Object.fromEntries(Object.entries(all).slice(0, given.split(",").length)),
  });
  return {
    ...(levels && {
      "a few levels": leveled("1,2,2,3"),
      "every level": leveled("1,2,2,2,2,2,3,3,3,3,3,3"),
      "two in the first level": leveled("1,1,2,2,2"),
    }),
    sample: { fields: sampleFields, images: few },
    "only what is required": { fields: least, images: few },
    "every image": { fields: sampleFields, images: all },
    "the longest words": { fields: { ...long, ...chosen(template, 0) }, images: few },
    "the longest words and every image": {
      fields: { ...long, ...chosen(template, -1) },
      images: all,
    },
    "the widest words": {
      fields: { ...widest(template), ...largest(template), ...chosen(template, 1) },
      images: few,
    },
    ...Object.fromEntries(values),
  };
}

export function sheetOf(
  id: string,
  { fields, images }: SheetCase,
  format: CampaignFormat = CAMPAIGN_FORMATS["instagram-post"],
  locale: Language = "gl",
): Sheet {
  const brand = new BrandStage(HACKUDC_2027, { repo: "/repo", files: standInFiles("/brand") });
  const sheet = SHEETS[id];
  if (!sheet) throw new Error(`No sheet for ${id}`);
  return sheet({ formatId: "screen", format, locale, fields, images, brand });
}
