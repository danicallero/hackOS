import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Language } from "@hackos/shared/locale";
import { FLAT_FEET, FLAT_RATIO } from "../blocks/flat-emilia.js";
import type { Box } from "../blocks/poster.js";
import {
  around,
  arrives,
  bottomOf,
  flatPicture,
  frameOf,
  picture,
  roomiest,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  slab,
  stack,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420, H60: a prize and the project that won it, under its picture or Emilia with the cup. */
export const winnersTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.winners,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    prize: "Premio del público",
    project: "Marea",
    position: "1",
    team: "Os Percebes",
  },
  compose: (input) => sheetDocument(input, winnersSheet(input)),
};

const ORDINALS: Record<Language, (position: string) => string> = {
  es: (position) => `${position}.º`,
  gl: (position) => `${position}.º`,
  en: (position) => ({ "1": "1st", "2": "2nd", "3": "3rd" })[position] ?? position,
};

/** Emilia and the cup, down to her soles. */
const VIEW: Box = { left: 0.26, top: 0.17, width: 0.65, height: FLAT_FEET - 0.17 };

export function winnersSheet(input: TemplateInput): Sheet {
  const { fields, format, locale, images } = input;
  const frame = frameOf(input);
  const { body, shape, unit } = frame;
  const isWide = shape === "wide";
  const prize = fields.position
    ? `${ORDINALS[locale](fields.position)} ${fields.prize}`
    : fields.prize;
  const sponsor = [fields.sponsorLabel, fields.sponsor].filter(Boolean).join(" ");
  const words = stack(
    frame,
    isWide
      ? { ...body, width: body.width * 0.5 }
      : { ...body, top: body.top + body.height * 0.5, height: body.height * 0.5 },
    [
      { id: "prize", text: prize, max: 54, lines: 2, color: "yellow" },
      {
        id: "project",
        text: fields.project,
        max: isWide ? 260 : 300,
        lines: 4,
        grows: true,
        gap: 36,
      },
      { id: "team", text: fields.team, max: 50, lines: 2, gap: 40 },
      { id: "members", text: fields.members, face: "text", max: 32, lines: 4, gap: 18 },
      { id: "sponsor", text: sponsor, face: "text", max: 32, lines: 2, gap: 28 },
      { id: "edition", text: fields.edition, face: "text", max: 32, lines: 1, gap: 18 },
    ],
    "bottom",
  );
  const start = words[0]?.box.top ?? body.top;
  const place: Box = isWide
    ? {
        left: body.left + body.width * 0.53,
        top: 0,
        width: format.width - body.left - body.width * 0.53,
        height: format.height,
      }
    : { left: 0, top: 0, width: format.width, height: start - 64 * unit };
  const photo = images.project;
  if (photo) {
    return {
      ...{ color: "red", frame },
      blocks: [picture(input, photo, { id: "photo", box: place }, "object-fit:cover"), ...words],
      motion: arrives("photo", isWide ? "translateX(100%)" : "translateY(-100%)"),
    };
  }
  const line = 10 * unit;
  const floor = isWide ? bottomOf(body) : bottomOf(place);
  const top = isWide ? body.top : frame.area.top * (shape === "tall" ? 0.8 : 1);
  const stands = roomiest((VIEW.width / VIEW.height) * FLAT_RATIO, [
    { ...place, top, width: place.width - 60 * unit, height: floor - top },
  ]);
  const { drawing, motion } = flatPicture(input, "trophy", "red", {
    id: "emilia",
    box: around(VIEW, stands),
    solid: [VIEW],
    touches: ["floor"],
  });
  const ground = slab(
    "floor",
    { left: place.left, top: floor - line / 2, width: place.width, height: line },
    "navy",
  );
  return { color: "red", frame, blocks: [ground, drawing, ...words], motion };
}
