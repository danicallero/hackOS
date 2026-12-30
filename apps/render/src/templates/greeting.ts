import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { FLAT_RATIO } from "../blocks/flat-emilia.js";
import type { Box } from "../blocks/poster.js";
import {
  around,
  type Color,
  endOf,
  flatPicture,
  frameOf,
  restOf,
  roomiest,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: a greeting for a date or a moment of the edition: a few words and Emilia, very close. */
export const greetingTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.greeting,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: { headline: "¡Feliz 2027!", drawing: "newYear" },
  compose: (input) =>
    sheetDocument(
      input,
      greetingSheet(input),
      ".turn-firework, .turn-firework-late, .turn-confetti { display: none; }",
    ),
};

export type GreetingDrawing = (typeof CAMPAIGN_TEMPLATES.greeting.fieldValues.drawing)[number];

interface Scene {
  color: Color;
  /** The part of the drawing that has to be seen, from 0 to 1. */
  view: Box;
}

const SCENES: Record<GreetingDrawing, Scene> = {
  newYear: { color: "yellow", view: { left: 0.35, top: 0, width: 0.52, height: 0.62 } },
  party: { color: "yellow", view: { left: 0.13, top: 0.04, width: 0.56, height: 0.6 } },
  gift: { color: "red", view: { left: 0.09, top: 0.17, width: 0.76, height: 0.72 } },
  favourite: { color: "red", view: { left: 0.35, top: 0.16, width: 0.55, height: 0.62 } },
  hello: { color: "sky", view: { left: 0.35, top: 0.16, width: 0.53, height: 0.62 } },
  goodbye: { color: "paper", view: { left: 0.06, top: 0.14, width: 0.86, height: 0.8 } },
  ship: { color: "sky", view: { left: 0.09, top: 0.1, width: 0.86, height: 0.8 } },
};

export function greetingSheet(input: TemplateInput): Sheet {
  const { fields, format } = input;
  const frame = frameOf(input);
  const { body, shape, unit } = frame;
  const name = (fields.drawing || "newYear") as GreetingDrawing;
  const { color, view } = SCENES[name];
  const isWide = shape === "wide";
  const headline = { id: "headline", text: fields.headline, max: isWide ? 190 : 280 };
  const words = stack(
    frame,
    isWide
      ? { ...body, width: body.width * 0.46 }
      : { ...body, height: body.height * (shape === "tall" ? 0.4 : 0.48) },
    [
      { id: "edition", text: fields.edition, face: "text", max: 38, lines: 1 },
      { ...headline, lines: 4, grows: true, gap: 32 },
      { id: "lead", text: fields.lead, face: "text", max: 42, lines: 4, gap: 44 },
    ],
  );
  const places = isWide
    ? [
        {
          left: body.left + body.width * 0.48,
          top: format.height * 0.06,
          width: format.width - body.left - body.width * 0.48 - 40 * unit,
          height: format.height * 0.94,
        },
      ]
    : restOf(frame, words, endOf(words, body.top) + 50 * unit).map((place) => ({
        ...place,
        width: place.width - 28 * unit,
      }));
  const box = around(view, roomiest((view.width / view.height) * FLAT_RATIO, places));
  const { drawing, motion } = flatPicture(input, name, color, {
    ...{ id: "emilia", box },
    solid: [view],
  });
  return { color, frame, blocks: [drawing, ...words], motion };
}
