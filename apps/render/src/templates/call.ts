import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { type Box, need } from "../blocks/poster.js";
import {
  arrives,
  bottomOf,
  endOf,
  frameOf,
  linkItems,
  moved,
  picture,
  restOf,
  rightOf,
  roomiest,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: a call for people. The crab turns up with its laptop, ready to help. */
export const callTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.call,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "Buscamos mentores",
    lead: "Échale una mano a quien empieza.",
    cta: "hackudc.com/mentores",
  },
  compose: (input) => sheetDocument(input, callSheet(input)),
};

/** Its laptop and claws, and the narrower body under them. */
const SOLID: readonly Box[] = [
  { left: 0, top: 0, width: 1, height: 0.62 },
  { left: 0.14, top: 0.62, width: 0.74, height: 0.38 },
];

/** How much of the crab shows; the rest is under the edge of the piece. */
const SHOWN = 0.88;

const factItems = (fields: Readonly<Record<string, string>>): StackItem[] =>
  [1, 2, 3].flatMap((index): StackItem[] => [
    { id: `fact${index}`, text: fields[`fact${index}`], max: 72, lines: 1, gap: 34 },
    {
      ...{ id: `fact${index}-label`, text: fields[`fact${index}Label`], face: "text" },
      ...{ max: 30, lines: 2, gap: fields[`fact${index}`] ? 14 : 34 },
    },
  ]);

export function callSheet(input: TemplateInput): Sheet {
  const { fields, brand, format } = input;
  const frame = frameOf(input);
  const { body, shape, unit, area } = frame;
  const isWide = shape === "wide";
  const crab = need(brand.library.characters, "crabLaptop", brand.library);
  const ratio = crab.width / crab.height;
  const says: StackItem[] = [
    {
      id: "headline",
      text: fields.headline,
      max: shape === "tall" ? 190 : 176,
      lines: 4,
      grows: true,
    },
    { id: "lead", text: fields.lead, face: "text", max: 44, lines: 4, gap: 44 },
    ...linkItems(fields, { max: 46 }),
  ];
  const facts = factItems(fields);
  const edition: StackItem = {
    id: "edition",
    text: fields.edition,
    face: "text",
    max: 30,
    lines: 1,
  };

  if (isWide) {
    const height = format.height * 0.86;
    const width = height * ratio;
    const left = format.width - width - 70 * unit;
    const box = { ...body, width: left - body.left - 30 * unit };
    const blocks = stack(frame, { ...box, height: body.height * 0.66 }, says);
    const end = endOf(blocks, box.top) + 40 * unit;
    const bottom = bottomOf(body);
    const columns = [0, 1, 2].flatMap((index) =>
      stack(
        frame,
        {
          left: box.left + (index * box.width) / 3,
          top: end,
          width: box.width / 3 - 24 * unit,
          height: bottom - end,
        },
        facts.slice(index * 2, index * 2 + 2),
      ),
    );
    const spare = bottom - endOf(columns, end);
    const row = columns.map((block) => moved(block, { top: block.box.top + spare }));
    const top = format.height - height * SHOWN;
    return {
      color: "sky",
      frame,
      blocks: [
        picture(input, crab, { id: "crab", box: { left, top, width, height } }),
        ...blocks,
        ...row,
        ...stack(
          frame,
          {
            ...area,
            left: rightOf(frame.logo) + 64 * unit,
            width: left - rightOf(frame.logo) - 90 * unit,
          },
          [edition],
          "bottom",
        ),
      ],
      motion: arrives("crab", `translateY(${Math.round(height)}px)`),
    };
  }

  const blocks = stack(frame, { ...body, height: body.height * 0.52 }, says);
  const end = endOf(blocks, body.top);
  const column = {
    ...body,
    top: end + 40 * unit,
    width: body.width * 0.4,
    height: bottomOf(body) - end - 40 * unit,
  };
  const beside = stack(frame, column, [...facts, { ...edition, gap: 34 }], "bottom");
  const places = restOf(frame, beside, end + 44 * unit).map((place) => ({
    ...place,
    width: place.width - 28 * unit,
  }));
  const shown = roomiest(ratio / SHOWN, places);
  const height = shown.height / SHOWN;
  return {
    color: "sky",
    frame,
    blocks: [
      picture(input, crab, {
        id: "crab",
        box: { ...shown, height },
        solid: SOLID,
      }),
      ...blocks,
      ...beside,
    ],
    motion: arrives("crab", `translateY(${Math.round(height)}px)`),
  };
}
