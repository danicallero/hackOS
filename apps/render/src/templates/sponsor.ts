import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Box } from "../blocks/poster.js";
import {
  arrives,
  besideLogo,
  bottomOf,
  type Color,
  colorOf,
  frameOf,
  mark,
  picture,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  stack,
  words,
} from "../blocks/sheet.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

/**
 * #1420, #2207: a new sponsor in the folder of the 2026 posts, whose corners leave room for the
 * package it takes, written as a tag that opens and closes.
 */
export const sponsorTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.sponsor,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "¡Bienvenido, patrocinador!",
    sponsor: "Nimbora",
    package: "admin",
  },
  compose: (input) => sheetDocument(input, sponsorSheet(input)),
};

const SURFACES: Record<"light" | "dark", { color: Color; folder: Color; tag: Color }> = {
  light: { color: "navy", folder: "paper", tag: "yellow" },
  dark: { color: "sky", folder: "navy", tag: "red" },
};

interface Notch {
  width: number;
  height: number;
}

/** A folder without its top left corner and, with a package, its bottom right one. */
function folderPath(
  { width: w, height: h }: Box,
  first: Notch,
  last: Notch | null,
  r: number,
): string {
  const curve = (x: number, y: number, toX: number, toY: number) => `Q${x} ${y} ${toX} ${toY}`;
  return [
    `M0 ${first.height + r}`,
    curve(0, first.height, r, first.height),
    `H${first.width - r}`,
    curve(first.width, first.height, first.width, first.height - r),
    `V${r}`,
    curve(first.width, 0, first.width + r, 0),
    `H${w - r}`,
    curve(w, 0, w, r),
    ...(last
      ? [
          `V${h - last.height - r}`,
          curve(w, h - last.height, w - r, h - last.height),
          `H${w - last.width + r}`,
          curve(w - last.width, h - last.height, w - last.width, h - last.height + r),
          `V${h - r}`,
          curve(w - last.width, h, w - last.width - r, h),
        ]
      : [`V${h - r}`, curve(w, h, w - r, h)]),
    `H${r}`,
    `${curve(0, h, 0, h - r)}Z`,
  ].join(" ");
}

const TAG_SIZE = 74;
/** Any taller, a folder looks like a sheet of paper. */
const TALLEST = 1.1;
/** How much of the folder's free middle the logo takes. */
const FILL = { width: 0.76, height: 0.62 };

export function sponsorSheet(input: TemplateInput): Sheet {
  const { fields, images } = input;
  const frame = frameOf(input);
  const { shape, unit, type } = frame;
  const isWide = shape === "wide";
  const { color, folder, tag } = SURFACES[fields.logoSurface === "dark" ? "dark" : "light"];

  const folderLeft = frame.area.left + frame.area.width * 0.42;
  const details = besideLogo(
    frame,
    [{ id: "edition", text: fields.edition, face: "text", max: 30, lines: 1 }],
    isWide ? { right: folderLeft - 40 * unit } : {},
  );
  const floor = Math.min(
    bottomOf(frame.body),
    ...details.map(({ box }) => (box.top < frame.logo.top ? box.top - 40 * unit : box.top)),
  );
  const body = { ...frame.body, height: floor - frame.body.top };
  const says = stack(
    frame,
    isWide ? { ...body, width: body.width * 0.36 } : { ...body, height: body.height * 0.34 },
    [
      { id: "headline", text: fields.headline, max: isWide ? 104 : 108, lines: isWide ? 5 : 3 },
      { id: "lead", text: fields.lead, face: "text", max: 36, lines: 6, gap: 36 },
    ],
  );
  const saysHeight = Math.max(0, ...says.map(({ box }) => box.top + box.height - body.top));
  const free = body.height - saysHeight - 60 * unit;
  const box: Box = isWide
    ? { ...frame.area, left: folderLeft, width: body.width * 0.58 }
    : { ...body, height: Math.min(free, body.width * TALLEST) };
  const under = says.map((block) => ({
    ...block,
    box: {
      ...block.box,
      top: block.box.top + (isWide ? body.height - saysHeight : box.height + 60 * unit),
    },
  }));

  // It can come written as the tag it is.
  const name = fields.package?.replace(/[<>/\s]/g, "");
  const tagRoom = { ...box, width: box.width * 0.62, height: TAG_SIZE * 1.4 * type };
  const style = { max: TAG_SIZE * type, lines: 1, color: tag };
  const opens = name ? words("opens", `<${name}>`, tagRoom, style) : null;
  const closes = name ? words("closes", `</${name}>`, tagRoom, style) : null;
  const gap = 26 * unit;
  const notch = {
    first: opens
      ? { width: opens.box.width + gap, height: opens.box.height + gap }
      : { width: box.width * 0.4, height: 70 * unit },
    last: closes ? { width: closes.box.width + gap, height: closes.box.height + gap } : null,
  };
  if (closes) {
    closes.box.left = box.left + box.width - closes.box.width;
    closes.box.top = box.top + box.height - closes.box.height;
  }
  const radius = Math.min(38 * unit, (notch.first.height - 1) / 2);
  const path = folderPath(box, notch.first, notch.last, radius);
  const inner = {
    top: box.top + notch.first.height,
    height: box.height - notch.first.height - (notch.last?.height ?? 0),
  };
  const logo = images.logo;
  const fitted = logo
    ? Math.min((box.width * FILL.width) / logo.width, (inner.height * FILL.height) / logo.height)
    : 0;
  const art = logo && {
    width: logo.width * fitted,
    height: logo.height * fitted,
    left: box.left + (box.width - logo.width * fitted) / 2,
    top: inner.top + (inner.height - logo.height * fitted) / 2,
  };
  return {
    color,
    frame,
    blocks: [
      mark(
        "folder",
        box,
        `<svg viewBox="0 0 ${box.width} ${box.height}" style="position:absolute;inset:0;width:100%;height:100%" role="img" aria-label="${escapeHtml(fields.sponsor ?? "")}"><path d="${path}" fill="${colorOf(folder)}"/></svg>`,
      ),
      ...(logo && art
        ? [{ ...picture(input, logo, { id: "sponsor-logo", box: art }), role: "mark" as const }]
        : []),
      ...(opens ? [opens] : []),
      ...(closes ? [closes] : []),
      ...under,
      ...details,
    ],
    motion: arrives("sponsor-logo", "scale(0)", { lasts: 900 }),
  };
}
