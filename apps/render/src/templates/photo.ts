import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Box } from "../blocks/poster.js";
import {
  besideLogo,
  bottomOf,
  type Color,
  frameOf,
  linkItems,
  moves,
  picture,
  rightOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: a photo and a few words, for what a drawing cannot tell: how it went, or who was there. */
export const photoTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.photo,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "Así fue el sábado",
    lead: "36 horas dan para mucho.",
    color: "navy",
  },
  compose: (input) => sheetDocument(input, photoSheet(input)),
};

const COLORS: Record<string, Color> = { navy: "navy", red: "red", yellow: "yellow", sky: "sky" };

/** The height that the words take, or their width in a wide piece; the photo has the rest. */
const WORDS = { wide: 0.46, square: 0.32, post: 0.27, tall: 0.2 } as const;

export function photoSheet(input: TemplateInput): Sheet {
  const { fields, format, images } = input;
  const frame = frameOf(input);
  const { area, body, shape, unit } = frame;
  const isWide = shape === "wide";
  const details = besideLogo(
    frame,
    [
      { id: "edition", text: fields.edition, face: "text", max: 30, lines: 1 },
      ...linkItems(fields, { max: 34, gap: 14 }),
    ],
    isWide ? { right: format.width * WORDS.wide, rises: 170 } : { rises: 110 },
  );
  const end = Math.min(bottomOf(body), ...details.map(({ box }) => box.top - 40 * unit));
  const items: StackItem[] = [
    { id: "headline", text: fields.headline, max: isWide ? 90 : 130, lines: 4, grows: true },
    { id: "lead", text: fields.lead, face: "text", max: 36, lines: 4, gap: 30 },
  ];
  const room: Box = isWide
    ? { ...area, width: format.width * WORDS.wide - area.left, height: end - area.top }
    : {
        ...{ left: area.left, width: area.width },
        ...{ top: end - format.height * WORDS[shape], height: format.height * WORDS[shape] },
      };
  const said = stack(frame, room, items, isWide ? "middle" : "bottom");
  const photoBox: Box = isWide
    ? {
        ...{ left: rightOf(room) + 50 * unit, top: 0 },
        ...{ width: format.width - rightOf(room) - 50 * unit, height: format.height },
      }
    : {
        ...{ left: 0, top: 0, width: format.width },
        height: Math.min(...said.map(({ box }) => box.top)) - 52 * unit,
      };
  const { photo } = images;
  return {
    color: COLORS[fields.color ?? ""] ?? "navy",
    frame,
    blocks: [
      ...(photo
        ? [
            picture(
              input,
              photo,
              { id: "photo", box: photoBox, leaves: true },
              "object-fit:cover;object-position:50% 40%",
            ),
          ]
        : []),
      ...said,
      ...details,
    ],
    motion: `#photo { overflow: hidden; }
      ${moves(
        "photo img",
        "closes-in",
        "from { transform: scale(1.08); } to { transform: none; }",
        {
          ...{ at: 0, lasts: 5000, origin: "50% 40%", easing: "ease-out" },
        },
      )}`,
  };
}
