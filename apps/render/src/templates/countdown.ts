import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { type Box, need } from "../blocks/poster.js";
import {
  arrives,
  bottomOf,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  linkItems,
  picture,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  sheetDocument,
  stack,
  type Words,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: how much is left until something. Emilia, enormous, looks in from below. */
export const countdownTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.countdown,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: { number: "30", after: "días", date: "26-28 febrero 2027" },
  compose: (input) => sheetDocument(input, countdownSheet(input)),
};

/** Of her drawing: the head and the neck, which is all that shows. */
const HEAD: Box = { left: 0.33, top: 0, width: 0.45, height: 0.16 };
const NECK: Box = { left: 0.33, top: 0.16, width: 0.42, height: 0.08 };
const CHEST: Box = { left: 0.2, top: 0.24, width: 0.55, height: 0.1 };

/** Where the head starts and its width, as shares of the piece. */
const LOOK = {
  wide: { head: 0.31, left: 0.6, top: 0.13 },
  square: { head: 0.4, left: 0.56, top: 0.44 },
  post: { head: 0.42, left: 0.5, top: 0.44 },
  tall: { head: 0.5, left: 0.47, top: 0.54 },
} as const;

function looking(input: TemplateInput, { format, shape }: Frame): Drawing {
  const { library } = input.brand;
  const emilia = need(library.characters, "emilia", library);
  const look = LOOK[shape];
  const { place, cta, infoLabel, edition } = input.fields;
  // In a tall piece the words are over her: with more of them, less of her shows.
  const lower = shape === "tall" && [place, cta, infoLabel, edition].some(Boolean) ? 0.08 : 0;
  const width = (look.head * format.width) / HEAD.width;
  return picture(input, emilia, {
    id: "emilia",
    box: {
      left: look.left * format.width - HEAD.left * width,
      top: (look.top + lower) * format.height,
      width,
      height: (width * emilia.height) / emilia.width,
    },
    solid: [HEAD, NECK, CHEST],
  });
}

const LARGEST = { wide: 560, square: 460, post: 680, tall: 640 } as const;

export function countdownSheet(input: TemplateInput): Sheet {
  const { fields } = input;
  const frame = frameOf(input);
  const { body, area, shape, unit, format } = frame;
  const emilia = looking(input, frame);
  const besideHead = emilia.box.left + HEAD.left * emilia.box.width - 40 * unit - area.left;
  const besideNeck = emilia.box.left + CHEST.left * emilia.box.width - 32 * unit - area.left;

  const details: StackItem[] = [
    { id: "date", text: fields.date, face: "text", max: 36, lines: 3 },
    { id: "place", text: fields.place, face: "text", max: 36, lines: 3, gap: 18 },
    { id: "edition", text: fields.edition, face: "text", max: 36, lines: 2, gap: 18 },
    ...linkItems(fields, { max: 40, gap: 24 }),
  ];
  const number: StackItem[] = [
    { id: "before", text: fields.before, max: 92, lines: 1 },
    { id: "number", text: fields.number, max: LARGEST[shape], lines: 1, grows: true, gap: 40 },
  ];
  const after: StackItem = { id: "after", text: fields.after, max: 150, lines: 2 };
  const hasDetails = details.some(({ text }) => text);
  const over = { ...body, height: emilia.box.top - body.top - 24 * unit };
  const words =
    shape === "wide" || shape === "tall"
      ? stack(frame, shape === "wide" ? { ...body, width: besideNeck } : over, [
          ...number,
          { ...after, max: 130, lines: 1, gap: 44 },
          ...details,
        ])
      : aroundHead();

  /** Where the head is lower than the words, they go on beside it, down to the logo. */
  function aroundHead(): Words[] {
    const top = stack(frame, over, number);
    const start = endOf(top, body.top) + 44 * unit;
    const column = { ...body, top: start, height: bottomOf(body) - start };
    const beside = stack(
      frame,
      { ...column, width: besideHead, height: column.height * (hasDetails ? 0.5 : 1) },
      [after],
    );
    const rest = endOf(beside, start) + 40 * unit;
    return [
      ...top,
      ...beside,
      ...stack(
        frame,
        { ...column, top: rest, width: besideNeck, height: bottomOf(body) - rest },
        details,
        "bottom",
      ),
    ];
  }
  return {
    color: "sky",
    frame,
    blocks: [emilia, ...words],
    motion: arrives("emilia", `translateY(${Math.round(format.height - emilia.box.top)}px)`, {
      lasts: 1200,
    }),
  };
}
