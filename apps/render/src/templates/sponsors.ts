import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { paintedAt } from "../blocks/cast.js";
import { type Floor, type Floors, houseOf } from "../blocks/house.js";
import { pavement } from "../blocks/setting.js";
import {
  arrives,
  besideLogo,
  bottomOf,
  type Drawing,
  endOf,
  frameOf,
  linkItems,
  picture,
  rightOf,
  rowsOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420, #2207: everybody who makes the edition possible, each in a window of the house of the public
 * site: the first level in the gallery, the second in the windows under it and the others together in
 * the ground floor.
 */
export const sponsorsTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.sponsors,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: { headline: "Lo hacen posible" },
  compose: (input) => sheetDocument(input, sponsorsSheet(input)),
};

/** How high Emilia is on the roof. */
const WALKER = { wide: 120, square: 116, post: 150, tall: 190 } as const;

const orderOf = (name: string) => Number(name.replace("logo", ""));

/** On the ground floor before the windows take a second row. */
const MOST_ON_GROUND = 6;
const WINDOWS_IN_ROW = 3;

/**
 * Who is in each part of the house. Without levels to tell them apart, they fill it in their order, as
 * many in the windows as under them while these are one row.
 */
function floorsOf(logos: Floor, levels = ""): Floors {
  const levelOf = levels.split(",").map((level) => Number(level) || Number.POSITIVE_INFINITY);
  const areKnown = levelOf.length === logos.length;
  if (!areKnown || new Set(levelOf).size === 1) {
    const others = logos.length - 1;
    const upstairs =
      1 + Math.max(Math.min(WINDOWS_IN_ROW, Math.ceil(others / 2)), others - MOST_ON_GROUND);
    return {
      gallery: logos.slice(0, 1),
      windows: logos.slice(1, upstairs),
      ground: logos.slice(upstairs),
      areEqual: areKnown,
    };
  }
  const among = (isIn: (level: number) => boolean) =>
    logos.filter((_, index) => isIn(levelOf[index] as number));
  return {
    gallery: among((level) => level <= 1),
    windows: among((level) => level === 2),
    ground: among((level) => level > 2),
    areEqual: false,
  };
}

export function sponsorsSheet(input: TemplateInput): Sheet {
  const { fields, format, images } = input;
  const frame = frameOf(input);
  const { area, shape, unit } = frame;
  const isWide = shape === "wide";
  const details = besideLogo(
    frame,
    [
      { id: "edition", text: fields.edition, face: "text" as const, max: 30, lines: 1 },
      ...linkItems(fields, { max: 34, gap: 14 }),
    ].map((item) => ({ ...item, color: "paper" as const })),
    { rises: 130 },
  );
  const floor =
    Math.min(frame.logo.top, ...details.map(({ box }) => box.top)) - (isWide ? 36 : 50) * unit;
  const walker = WALKER[shape] * unit;
  const column = isWide ? area.width * 0.36 : area.width;
  const said = stack(
    frame,
    { ...area, width: column, height: (floor - area.top) * (isWide ? 0.94 : 0.3) },
    [
      { id: "headline", text: fields.headline, max: isWide ? 140 : 104, lines: isWide ? 6 : 3 },
      { id: "lead", text: fields.lead, face: "text", max: 36, lines: 6, gap: 32 },
    ],
    isWide ? "middle" : "top",
  );
  const house = isWide
    ? { left: area.left + area.width * 0.41, width: format.width - area.left - area.width * 0.41 }
    : // The grid of a profile cuts the sides of a square.
      shape === "square"
      ? { left: area.left - 24 * unit, width: area.width + 48 * unit }
      : { left: format.width * 0.03, width: format.width * 0.94 };
  // She walks beside the last words when they are short, and under them when they are not.
  const from = house.left + house.width * 0.6;
  const beside = said
    .flatMap(rowsOf)
    .filter((row) => rightOf(row) > from)
    .map((row) => bottomOf(row) + walker + 14 * unit);
  const roof = isWide
    ? area.top * 0.5 + walker
    : Math.max(endOf(said, area.top) + 50 * unit, area.top + walker, ...beside);
  const logos = Object.entries(images).sort(([a], [b]) => orderOf(a) - orderOf(b));
  const { box, front, places } = houseOf(
    input,
    floorsOf(logos, fields.levels),
    { ...house, top: roof, height: floor - roof - 8 * unit },
    { isDark: fields.logoSurface === "dark" },
  );
  const emilia = paintedAt(input, "walker", ["characters", "emiliaKick"], {
    ...{ x: rightOf(box) - 92 * unit, ground: box.top + 5 * unit, height: walker },
  });
  const drawn = logos.flatMap(([name, asset]): Drawing[] => {
    const box = places.get(name);
    return box ? [{ ...picture(input, asset, { id: name, box }), role: "mark" }] : [];
  });
  return {
    ...{ color: "sky", ground: "navy", frame },
    blocks: [
      ...front,
      pavement(frame, floor, shade("navy")),
      emilia,
      ...drawn,
      ...said,
      ...details,
    ],
    motion: [
      arrives("walker", "translateX(60%)", { at: 200, lasts: 1400 }),
      ...drawn.map(({ id }, index) =>
        arrives(id, "scale(0)", { at: 380 + index * 90, lasts: 600 }),
      ),
    ].join("\n      "),
  };
}
