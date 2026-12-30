import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { FLAT_RATIO } from "../blocks/flat-emilia.js";
import type { Box } from "../blocks/poster.js";
import {
  around,
  arrives,
  besideLogo,
  endOf,
  type Frame,
  flatPicture,
  frameOf,
  linkItems,
  picture,
  restOf,
  roomiest,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: a workshop, talk or activity of the schedule. Emilia presents it, or its speaker does. */
export const activityTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.activity,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    title: "Contenedores desde cero",
    speaker: "Ana Ferreiro",
    role: "Nimbora",
    time: "17:30",
    day: "Sábado 27",
    place: "Laboratorio 1.2",
  },
  compose: (input) => sheetDocument(input, activitySheet(input)),
};

/** How much of the width the time and place can take. */
const COLUMN = { wide: 0.52, square: 0.46, post: 0.46, tall: 0.7 } as const;

/** The part of the drawing with something on it. */
const DRAWN = { left: 0.17, top: 0.04, width: 0.75, height: 0.88 };

const titleItems = (fields: TemplateInput["fields"], max: number): StackItem[] => [
  { id: "kind", text: fields.kind, face: "text", max: 40, lines: 1 },
  { id: "title", text: fields.title, max, lines: 5, grows: true, gap: 30 },
  { id: "speaker", text: fields.speaker, max: 46, lines: 2, gap: 44 },
  { id: "role", text: fields.role, face: "text", max: 34, lines: 2, gap: 16 },
  { id: "lead", text: fields.lead, face: "text", max: 36, lines: 4, gap: 32 },
];

const whenItems = (fields: TemplateInput["fields"]): StackItem[] => [
  { id: "time", text: fields.time, max: 140, lines: 2, color: "red" },
  { id: "day", text: fields.day, max: 48, lines: 2, gap: 32 },
  { id: "place", text: fields.place, max: 48, lines: 3, gap: 14 },
  ...linkItems(fields, { max: 36, gap: 32 }),
];

/** Of the photo of a person: a narrow strip would cut the face. */
const PORTRAIT = 0.8;

function presenter(input: TemplateInput, { format, unit }: Frame, places: readonly Box[]) {
  const { photo } = input.images;
  if (photo) {
    const portraits = places.map((place) => roomiest(PORTRAIT, [place]).width);
    const box = places[portraits.indexOf(Math.max(...portraits))] as Box;
    return {
      drawing: picture(
        input,
        photo,
        { id: "photo", box },
        "object-fit:cover;object-position:50% 25%",
      ),
      motion: arrives("photo", `translateX(${Math.round(format.width - box.left)}px)`),
    };
  }
  const margin = 28 * unit;
  const inside = places.map((place) => ({
    ...place,
    width: place.width - margin,
    height: place.height - margin,
  }));
  const box = around(DRAWN, roomiest((DRAWN.width / DRAWN.height) * FLAT_RATIO, inside));
  return flatPicture(input, "chart", "yellow", { id: "emilia", box, solid: [DRAWN] });
}

export function activitySheet(input: TemplateInput): Sheet {
  const { fields, format } = input;
  const frame = frameOf(input);
  const { body, shape, unit } = frame;
  const isWide = shape === "wide";
  const title = stack(
    frame,
    isWide
      ? { ...body, width: body.width * 0.52, height: body.height * 0.58 }
      : { ...body, height: body.height * 0.46 },
    titleItems(fields, isWide ? 150 : 160),
  );
  const start = endOf(title, body.top) + 56 * unit;
  const column = body.width * COLUMN[shape];
  const when = stack(
    frame,
    { ...body, top: start, width: column, height: body.top + body.height - start },
    whenItems(fields),
    isWide ? "bottom" : "top",
  );
  const left = body.left + column + 40 * unit;
  const details = besideLogo(
    frame,
    [{ id: "edition", text: fields.edition, face: "text", max: 30, lines: 1 }],
    { right: isWide ? left - 20 * unit : undefined },
  );
  const top = input.images.photo ? 0 : format.height * 0.1;
  const places = isWide
    ? [{ left, top, width: format.width - left, height: format.height - top }]
    : restOf(frame, [...when, ...details], start);
  const { drawing, motion } = presenter(input, frame, places);
  return { color: "yellow", frame, blocks: [drawing, ...title, ...when, ...details], motion };
}
