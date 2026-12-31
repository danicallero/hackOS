import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { paintedAt } from "../blocks/cast.js";
import type { Box } from "../blocks/poster.js";
import { GALLERY_RATIO, gallery } from "../blocks/setting.js";
import {
  arrives,
  type Block,
  bottomOf,
  type Color,
  centered,
  colorOf,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  mark,
  moved,
  picture,
  rightOf,
  rowsOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Shape,
  type Sheet,
  sheetDocument,
  stack,
  type Words,
  words,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

/**
 * #1420, #2207: a new sponsor. The galleries of the 2027 poster have the banner of the event on
 * the roof and the logo of the company on the front, and the news is over them, or on their left
 * in a wide piece.
 */
export const sponsorTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.sponsor,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "¡Nuevo patrocinador!",
    sponsor: "Nimbora",
    package: "admin",
  },
  compose: (input) => sheetDocument(input, sponsorSheet(input)),
};

const LOOKS: Record<
  Shape,
  {
    headline: number;
    name: number;
    lead: number;
    /** Of the height, for the words. */
    words: number;
    /** Width of the logo of the event, and of the widest panel over the one of the house. */
    logo: number;
    panel: number;
    walker: number;
  }
> = {
  wide: { headline: 120, name: 60, lead: 32, words: 1, logo: 480, panel: 0.76, walker: 116 },
  square: { headline: 84, name: 50, lead: 28, words: 0.36, logo: 500, panel: 0.62, walker: 110 },
  post: { headline: 124, name: 66, lead: 34, words: 0.38, logo: 600, panel: 0.74, walker: 140 },
  tall: { headline: 100, name: 56, lead: 30, words: 0.42, logo: 640, panel: 0.8, walker: 180 },
};
const PAD = { x: 58, y: 40 };

/** Width of the panel over its height, which follows the logo. */
const RATIOS = { least: 1.2, most: 1.7 };
/** How much of the panel the logo takes. */
const FILL = { width: 0.76, height: 0.54 };
/** A frame of the other color keeps the panel apart from the white of the house. */
const PANELS: Record<"light" | "dark", { inside: Color; frame: Color; tag: Color }> = {
  light: { inside: "paper", frame: "navy", tag: "red" },
  dark: { inside: "navy", frame: "paper", tag: "yellow" },
};

/** The color of real cloth, which does not follow the edition. */
const CLOTH = { fill: "#ffeed8", edge: "#f7d5a6" };

/** The banner, pinned by its upper corners and loose at the sides and the foot. */
function banner(box: Box, unit: number): Drawing {
  const { width: w, height: h } = box;
  const sway = 13 * unit;
  const side = (inset: number, top: number) => {
    const [left, right, foot] = [inset, w - inset, h - inset];
    const down = `C${left + sway} ${h * 0.3} ${left - sway} ${h * 0.62} ${left + sway * 0.6} ${foot}`;
    const along = `C${w * 0.3} ${foot - sway * 1.2} ${w * 0.62} ${foot + sway * 1.2} ${right - sway * 0.3} ${foot - sway * 0.2}`;
    const up = `C${right - sway * 1.6} ${h * 0.66} ${right + sway} ${h * 0.34} ${right} ${top}`;
    return `M${left} ${top}${down}${along}${up}`;
  };
  return {
    ...{ kind: "drawing", role: "setting", id: "banner", box },
    html: `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;overflow:visible"><path d="${side(0, 0)}Z" fill="${CLOTH.fill}" stroke="${CLOTH.edge}" stroke-width="${4 * unit}" stroke-linejoin="round"/><path d="${side(17 * unit, 8 * unit)}" fill="none" stroke="${shade("red")}" stroke-width="${4 * unit}" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  };
}

/**
 * The logo of the company on the front, under the package it takes, written as in the 2026 posts.
 */
function panel(input: TemplateInput, { unit, type }: Frame, place: Box): Block[] {
  const { fields, images } = input;
  const { logo } = images;
  const look = PANELS[fields.logoSurface === "dark" ? "dark" : "light"];
  const ratio = Math.min(RATIOS.most, Math.max(RATIOS.least, logo ? logo.width / logo.height : 1));
  const height = Math.min(place.height, place.width / ratio);
  const width = height * ratio;
  const box = { left: place.left + (place.width - width) / 2, top: place.top, width, height };
  const board: Drawing = {
    ...mark(
      "panel",
      box,
      `<div role="img" aria-label="${escapeHtml(fields.sponsor ?? "")}" style="position:absolute;inset:0;border-radius:${30 * unit}px;border:${13 * unit}px solid ${colorOf(look.frame)};background:${colorOf(look.inside)}"></div>`,
    ),
    touches: ["package"],
  };
  // It can come written as the tag it is.
  const name = fields.package?.replace(/[<>/\s]/g, "");
  const inner = { ...box, left: box.left + 40 * unit, width: width - 80 * unit };
  const tag = name
    ? centered(
        words(
          "package",
          `< ${name} />`,
          { ...inner, top: box.top + height * 0.12, height: height * 0.13 },
          { max: 46 * type, lines: 1, color: look.tag },
        ),
        inner,
      )
    : null;
  if (!logo) return [board, ...(tag ? [tag] : [])];
  const top = tag ? bottomOf(tag.box) - height * 0.04 : box.top;
  const room = bottomOf(box) - top;
  const scale = Math.min((width * FILL.width) / logo.width, (height * FILL.height) / logo.height);
  const size = { width: logo.width * scale, height: logo.height * scale };
  const art = {
    ...size,
    left: box.left + (width - size.width) / 2,
    top: top + (room - size.height) / 2,
  };
  return [
    board,
    ...(tag ? [tag] : []),
    { ...picture(input, logo, { id: "sponsor-logo", box: art }), role: "mark" },
  ];
}

/** The front of the house down to the edge, with what hangs from it and Emilia on its roof. */
function house(
  input: TemplateInput,
  frame: Frame,
  { left, top, width, floor }: { left: number; top: number; width: number; floor: number },
  cloth: Box,
): Block[] {
  const { format } = input;
  const { shape, unit } = frame;
  const look = LOOKS[shape];
  const storey = width * GALLERY_RATIO;
  const floors = Array.from({ length: Math.ceil((format.height - top) / storey) }, (_, index) =>
    gallery(
      input,
      `galleries${index}`,
      { left, top: top + index * storey * 0.985, width },
      format.height,
      { front: shade("paper"), wall: shade("skyPlain") },
    ),
  );
  const from = bottomOf(cloth) + 46 * unit;
  const place = {
    left: left + (width * (1 - look.panel)) / 2,
    ...{ top: from, width: width * look.panel, height: floor - from },
  };
  const walker = paintedAt(input, "walker", ["characters", "emiliaKick"], {
    x: left + width - 78 * unit,
    ground: top + 7 * unit,
    height: look.walker * unit,
  });
  return [...floors, walker, banner(cloth, unit), ...panel(input, frame, place)];
}

export function sponsorSheet(input: TemplateInput): Sheet {
  const { fields, format } = input;
  const start = frameOf(input);
  const { area, shape, unit, type } = start;
  const look = LOOKS[shape];
  const isWide = shape === "wide";
  const column = isWide ? { ...area, width: area.width * 0.47 } : area;
  const { top } = area;
  const height = area.height * look.words;
  const { headline = "", sponsor = "" } = fields;
  const isNamed = headline.toLocaleLowerCase().includes(sponsor.trim().toLocaleLowerCase());
  const gap = 40 * type;
  const more = stack(start, { ...column, height: height * 0.36 }, [
    { id: "lead", text: fields.lead, face: "text", max: look.lead, lines: 5 },
    { id: "edition", text: fields.edition, face: "text", max: look.lead * 0.9, lines: 1, gap: 20 },
  ]);
  const moreHeight = more.length > 0 ? endOf(more, column.top) - column.top + gap : 0;
  const who = stack(start, { ...column, height: 100 * type }, [
    {
      ...{ id: "sponsor", text: isNamed ? undefined : sponsor, color: "red" },
      ...{ max: look.name, lines: 1 },
    },
  ]);
  const whoHeight = who.length > 0 ? endOf(who, column.top) - column.top + gap : 0;
  const news = stack(start, { ...column, height: height - whoHeight - moreHeight }, [
    { id: "headline", text: fields.headline, max: look.headline, lines: 3 },
  ]);
  const newsHeight = endOf(news, column.top) - column.top;
  const spare = isWide ? (height - newsHeight - whoHeight - moreHeight) / 2 : 0;
  const set = (block: Words, down: number) => {
    const placed = moved(block, { top: block.box.top - column.top + down });
    return isWide ? placed : centered(placed, column);
  };
  const first = top + spare;
  const second = first + newsHeight + gap;
  const third = first + newsHeight + whoHeight + gap;
  const said = [
    ...news.map((block) => set(block, first)),
    ...who.map((block) => set(block, second)),
    ...more.map((block) => set(block, third)),
  ];

  const wall = isWide
    ? { left: rightOf(column) + 44 * unit, width: format.width - rightOf(column) - 84 * unit }
    : { left: format.width * 0.04, width: format.width * 0.92 };
  const lowest = Math.max(...said.map(({ box }) => bottomOf(box)));
  // She stands beside the last words when they are short, and under them when they are not.
  const [from, high] = [wall.left + wall.width - 170 * unit, look.walker * unit];
  const beside = said
    .flatMap(rowsOf)
    .filter((box) => rightOf(box) > from)
    .map((box) => bottomOf(box) + high + 16 * unit);
  const roof = isWide ? area.top + high : Math.max(lowest + 56 * type, high + 40 * unit, ...beside);
  const width = look.logo * unit;
  const logo = {
    ...{ width, height: (width * start.logo.height) / start.logo.width },
    ...{ left: wall.left + (wall.width - width) / 2, top: roof + (PAD.y + 4) * unit },
  };
  const cloth = {
    ...{ left: logo.left - PAD.x * unit, top: roof + 4 * unit },
    ...{ width: width + PAD.x * 2 * unit, height: logo.height + PAD.y * 2.3 * unit },
  };
  const frame = { ...start, logo };
  const floor = shape === "tall" ? bottomOf(area) : format.height - 64 * unit;
  return {
    ...{ color: "sky", logoColor: "red", frame },
    blocks: [...house(input, frame, { ...wall, top: roof, floor }, cloth), ...said],
    motion: [
      arrives("sponsor-logo", "scale(0)", { at: 500 }),
      arrives("walker", "translateX(60%)", { at: 200, lasts: 1400 }),
    ].join("\n      "),
  };
}
