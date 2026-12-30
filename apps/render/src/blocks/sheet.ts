import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { EMILIA_SPARK } from "@hackos/shared/mascot-art";
import type { BrandAsset } from "../brand/library.js";
import { shade } from "../brand/shades.js";
import { escapeHtml, type TemplateInput } from "../templates/template.js";
import { FLAT_CSS, FLAT_TONES, type FlatTone, flatEmilia, flatMotionCss } from "./flat-emilia.js";
import { EASE_OUT } from "./motion.js";
import { at, type Box, need, px, SMALLEST_TEXT } from "./poster.js";
import { qrSvg } from "./qr.js";
import { canvasAt, sceneDocument } from "./scene.js";
import { fitSize, type MeasuredFont, textWidth, wrappedLines } from "./text-fit.js";

/**
 * #1420, H55: what the 2027 posts share, and nothing else: one flat color, words on the left and a
 * small logo at the bottom. What is large in a piece, and where, is up to its template.
 */

export type Color = "navy" | "paper" | "sky" | "red" | "yellow";

const COLORS: Record<Color, string> = {
  navy: shade("navy"),
  paper: shade("paper"),
  sky: shade("skyPlain"),
  red: shade("red"),
  yellow: shade("yellow"),
};

export const colorOf = (color: Color) => COLORS[color];

/** What is written over each color, and the one that stands out on it. */
export const INKS: Record<Color, { text: Color; accent: Color; logo: "navy" | "cream" }> = {
  navy: { text: "paper", accent: "yellow", logo: "cream" },
  red: { text: "paper", accent: "yellow", logo: "cream" },
  yellow: { text: "navy", accent: "red", logo: "navy" },
  sky: { text: "navy", accent: "red", logo: "navy" },
  paper: { text: "navy", accent: "red", logo: "navy" },
};

export type Shape = "wide" | "square" | "post" | "tall";

/** By its proportions, so a format that does not exist yet gets a layout too. */
export function shapeOf({ width, height }: CampaignFormat): Shape {
  const ratio = width / height;
  if (ratio > 1.5) return "wide";
  if (ratio > 0.9) return "square";
  return ratio > 0.7 ? "post" : "tall";
}

/** Instagram shows the middle 3:4 of a post in the grid of a profile. */
const GRID_RATIO = 3 / 4;
const GRID_MARGIN = 16;

/** Where words can go: the safe zone, less what the grid of a profile cuts off. */
export function wordsArea(format: CampaignFormat): Box {
  const { width, height, safe } = format;
  const shape = shapeOf(format);
  const isInGrid = shape === "square" || shape === "post";
  const cut = isInGrid ? (width - height * GRID_RATIO) / 2 + GRID_MARGIN : 0;
  const left = Math.max(safe.left, cut);
  const right = Math.max(safe.right, cut);
  return {
    left,
    top: safe.top,
    width: width - left - right,
    height: height - safe.top - safe.bottom,
  };
}

const LOGO = { width: 270, gap: 56 };
const TYPE: Record<Shape, number> = { wide: 1.15, square: 1, post: 1, tall: 1.35 };

export interface Frame {
  format: CampaignFormat;
  shape: Shape;
  /** One pixel of a 1080 px wide post, or of a 900 px high landscape one. */
  unit: number;
  /** The same for the words, which are larger where a piece is read from further or at a glance. */
  type: number;
  area: Box;
  logo: Box;
  /** The area over the logo. */
  body: Box;
}

export const bottomOf = ({ top, height }: Box) => top + height;
export const rightOf = ({ left, width }: Box) => left + width;

export function frameOf({ format, brand }: Pick<TemplateInput, "format" | "brand">): Frame {
  const shape = shapeOf(format);
  const unit = shape === "wide" ? format.height / 900 : format.width / 1080;
  const area = wordsArea(format);
  const { width, height } = need(brand.library.logos, "horizontal-navy", brand.library);
  const logoWidth = LOGO.width * unit;
  const logoHeight = (logoWidth * height) / width;
  const logo = {
    left: area.left,
    top: bottomOf(area) - logoHeight,
    width: logoWidth,
    height: logoHeight,
  };
  const body = { ...area, height: area.height - logoHeight - LOGO.gap * unit };
  return { format, shape, unit, type: unit * TYPE[shape], area, logo, body };
}

interface Face {
  font: MeasuredFont;
  css: string;
  line: number;
  letterSpacing: number;
  /** From the top of a line to the top of its capitals, and their height, in ems. */
  above: number;
  capitals: number;
}

/** Arvo is for what a piece says and Inter for the rest, as in hackudc.com/brand. */
const FACES = {
  title: {
    font: "arvoBold",
    css: "font-family:Arvo, Inter, serif;font-weight:700",
    ...{ line: 1.06, letterSpacing: -0.02, above: 0.147, capitals: 0.74 },
  },
  text: {
    font: "interSemibold",
    css: "font-family:Inter, sans-serif;font-weight:600",
    ...{ line: 1.3, letterSpacing: 0, above: 0.287, capitals: 0.727 },
  },
} as const satisfies Record<string, Face>;

const BELOW = 0.22;
const ACCENT = 0.2;
const hasTallCapital = (text: string) => /[ÁÉÍÓÚÜÑÀÈÒ]/.test(text);
const hasTail = (text: string) => /[gjpqyçQÇ,;()¡¿]/.test(text);

export interface Words {
  kind: "words";
  id: string;
  text: string;
  /** What the letters take, from the top of the capitals to the end of the last line. */
  box: Box;
  size: number;
  lines: number;
  face: keyof typeof FACES;
  color: Color | null;
}

export interface WordsStyle {
  face?: keyof typeof FACES;
  /** Its largest size, in units. */
  max: number;
  /** The most lines it takes, when its box holds more. */
  lines?: number;
  color?: Color;
}

/** A word of one letter goes with the next one: "¡A comer!" never leaves its "¡A" alone. */
const joined = (text: string) => text.replace(/(^|\s)([¡¿]?\p{L})\s+/gu, "$1$2\u00a0");

/** The words at the largest size that their box holds without cutting any. */
export function words(
  id: string,
  written: string,
  box: Box,
  { face = "title", max, lines: most = Number.POSITIVE_INFINITY, color }: WordsStyle,
): Words {
  const text = joined(written);
  const { font, line, letterSpacing, capitals } = FACES[face];
  // Boxes are drawn in whole pixels: measured any wider, a full line would wrap.
  const room = Math.floor(box.width);
  const above = hasTallCapital(text) ? ACCENT : 0;
  const below = hasTail(text) ? BELOW : 0;
  const linesAt = (size: number) => wrappedLines(font, text, { size, room, letterSpacing });
  const heightAt = (size: number) => ((linesAt(size) - 1) * line + capitals + above + below) * size;
  let size = Math.floor(max);
  for (const word of text.split(/[^\S\u00a0]+/)) {
    size = Math.min(size, fitSize(font, word, { max: size, room, letterSpacing }));
  }
  while (size > 1 && (linesAt(size) > most || heightAt(size) > box.height)) size -= 1;
  const lines = linesAt(size);
  const width =
    lines === 1 ? Math.min(room, Math.ceil(textWidth(font, text, letterSpacing) * size)) : room;
  return {
    ...{ kind: "words", id, text, size, lines, face, color: color ?? null },
    box: { left: box.left, top: box.top, width, height: heightAt(size) },
  };
}

export const moved = <T extends { box: Box }>(block: T, place: Partial<Box>): T => ({
  ...block,
  box: { ...block.box, ...place },
});

function wordsHtml({ id, text, box, size, lines, face, color }: Words): string {
  const { css, line, above, letterSpacing } = FACES[face];
  const rise = (above - (hasTallCapital(text) ? ACCENT : 0)) * size;
  const style = [
    `left:${px(box.left)};top:${px(box.top - rise)}`,
    lines === 1 ? "white-space:nowrap" : `width:${px(box.width)}`,
    `${css};font-size:${px(size)};line-height:${line};letter-spacing:${letterSpacing}em`,
    ...(color ? [`color:${COLORS[color]}`] : []),
  ].join(";");
  return `<div id="${id}" class="words" style="${style}">${escapeHtml(text)}</div>`;
}

export interface StackItem extends WordsStyle {
  id: string;
  text: string | undefined;
  /** The space before it, in units. */
  gap?: number;
  /** Takes the height that the others leave; at most one of them. */
  grows?: boolean;
}

/** No more of the height than this goes to the words around the large ones, while they are legible. */
const LARGE_SHARE = 0.42;

/**
 * Words one under another. The one that grows gets the height the others leave; when that is too
 * little, the others shrink first.
 */
export function stack(
  { type }: Pick<Frame, "type">,
  box: Box,
  given: readonly StackItem[],
  align: "top" | "bottom" = "top",
): Words[] {
  const items = given.filter((item): item is StackItem & { text: string } => Boolean(item.text));
  const gapOf = (item: StackItem, index: number, scale: number) =>
    index === 0 ? 0 : (item.gap ?? 28) * type * scale;
  const place = (scale: number) => {
    const sized = items.map((item) =>
      item.grows
        ? null
        : words(
            item.id,
            item.text,
            { ...box, height: Number.POSITIVE_INFINITY },
            {
              ...item,
              max: Math.max(SMALLEST_TEXT, item.max * type * scale),
            },
          ),
    );
    const gaps = items.reduce((sum, item, index) => sum + gapOf(item, index, scale), 0);
    const rest = sized.reduce((sum, each) => sum + (each?.box.height ?? 0), gaps);
    return { sized, rest, left: box.height - rest };
  };
  const wanted = items.some(({ grows }) => grows) ? box.height * LARGE_SHARE : 0;
  let scale = 1;
  let placed = place(scale);
  while (scale > 0.4 && placed.left < wanted) {
    scale -= 0.04;
    placed = place(scale);
  }
  const blocks = items.map(
    (item, index) =>
      placed.sized[index] ??
      words(item.id, item.text, { ...box, height: placed.left }, { ...item, max: item.max * type }),
  );
  let top = box.top;
  const set = blocks.map((block, index) => {
    top += gapOf(items[index] as StackItem, index, scale);
    const at = moved(block, { top });
    top += block.box.height;
    return at;
  });
  const spare = align === "bottom" ? bottomOf(box) - top : 0;
  return set.map((block) => moved(block, { top: block.box.top + spare }));
}

/** Where a stack ends, or the top of its box when it has nothing. */
export const endOf = (blocks: readonly { box: Box }[], start: number) =>
  Math.max(start, ...blocks.map(({ box }) => bottomOf(box)));

/** An address, under what it is for. */
export const linkItems = (
  { infoLabel, cta }: Readonly<Record<string, string>>,
  { max = 40, gap = 36 }: { max?: number; gap?: number } = {},
): StackItem[] => [
  {
    id: "info-label",
    text: cta ? infoLabel : undefined,
    face: "text",
    max: max * 0.7,
    lines: 2,
    gap,
  },
  {
    ...{ id: "cta", text: cta || infoLabel, max, lines: 1, gap: cta && infoLabel ? 14 : gap },
  },
];

/**
 * Small words to the right of the logo, which end where it does. Any higher than the body leaves
 * them, they take room from what is over the logo, and the template has to count it.
 */
export function besideLogo(
  frame: Frame,
  items: readonly StackItem[],
  { right = rightOf(frame.area), rises = 84 }: { right?: number; rises?: number } = {},
): Words[] {
  const left = rightOf(frame.logo) + 44 * frame.unit;
  const height = rises * frame.unit;
  const box = { left, top: bottomOf(frame.logo) - height, width: right - left, height };
  return stack(frame, box, items, "bottom");
}

/** Anything drawn: what it takes of the piece, and the part of it that words cannot go under. */
export interface Drawing {
  kind: "drawing";
  id: string;
  box: Box;
  /** Inside the box, from 0 to 1; the whole box when left out. */
  solid?: readonly Box[];
  /** The words it is meant to touch. */
  touches?: readonly string[];
  html: string;
  /** Lines, bars and codes are part of what the piece says, not its drawing. */
  role: "art" | "mark";
}

const INSIDE = "position:absolute;inset:0;width:100%;height:100%";

export function picture(
  { brand }: Pick<TemplateInput, "brand">,
  asset: BrandAsset,
  drawing: Omit<Drawing, "kind" | "html" | "role">,
  style = "object-fit:contain",
): Drawing {
  const html = `<img src="${brand.use(asset).src}" alt="" style="${INSIDE};${style}" />`;
  return { ...drawing, ...{ kind: "drawing", role: "art", html } };
}

/** The ones of the wall fill her in with a dark color on red and navy, which is lost when large. */
const LARGE_TONES: Record<Color, FlatTone> = {
  ...FLAT_TONES,
  red: { ink: shade("navy"), fill: shade("paper"), ground: shade("red") },
};

/** A flat Emilia in the colors of the piece. Her gesture is the movement of the piece. */
export function flatPicture(
  { brand }: Pick<TemplateInput, "brand">,
  name: string,
  color: Color,
  drawing: Omit<Drawing, "kind" | "html" | "role">,
): { drawing: Drawing; motion: string } {
  const { id, box } = drawing;
  const whole = { left: 0, top: 0, width: box.width, height: box.height };
  const inner = `${id}-flat`;
  const tone = LARGE_TONES[color];
  // Beside an empty state they say she noticed something; at this size they are loose strokes.
  const html = flatEmilia(brand.library, name, whole, { id: inner, tone }).replaceAll(
    EMILIA_SPARK,
    "",
  );
  const motion = flatMotionCss(brand.library, [{ id: inner, name, start: 0.6 }]);
  return {
    drawing: { ...drawing, ...{ kind: "drawing", role: "art", html } },
    motion: `.flat { position: absolute; }
      ${FLAT_CSS}
      ${motion}`,
  };
}

/** The largest box of these proportions in any of the places, at the bottom right of its place. */
export function roomiest(ratio: number, places: readonly Box[]): Box {
  const boxes = places.map((place) => {
    const width = Math.max(0, Math.min(place.width, place.height * ratio));
    const height = width / ratio;
    return { left: rightOf(place) - width, top: bottomOf(place) - height, width, height };
  });
  return boxes.reduce((best, box) => (box.width > best.width ? box : best));
}

/** The box of a whole drawing, of which only this part, from 0 to 1, has to fill `box`. */
export function around(view: Box, box: Box): Box {
  const width = box.width / view.width;
  const height = box.height / view.height;
  return { left: box.left - view.left * width, top: box.top - view.top * height, width, height };
}

/**
 * Where a drawing can go under or beside the words of a tall piece, without touching the logo,
 * down to the edge.
 */
export function restOf(
  { format, logo, unit }: Frame,
  blocks: readonly Words[],
  from: number,
  gap = 44,
): Box[] {
  const cleared = rightOf(logo) + 28 * unit;
  const tops = [from, ...blocks.map(({ box }) => bottomOf(box) + gap * unit)];
  return tops.map((top) => {
    const beside = blocks.filter(({ box }) => bottomOf(box) > top);
    const left = Math.max(cleared, ...beside.map(({ box }) => rightOf(box) + 28 * unit));
    return { left, top, width: format.width - left, height: format.height - top };
  });
}

export const mark = (id: string, box: Box, html: string): Drawing => ({
  ...{ kind: "drawing", role: "mark", id, box, html },
});

export const slab = (id: string, box: Box, color: Color): Drawing =>
  mark(id, box, `<div style="${INSIDE};background:${COLORS[color]}"></div>`);

/** A QR code on the light ground that a scanner needs. */
export function code(target: string, box: Box): Drawing {
  const svg = qrSvg(target, { color: shade("navy"), quietZone: 3, shape: "rounded" });
  return mark(
    "qr",
    box,
    `<div class="code" style="${INSIDE};background:${COLORS.paper}">${svg}</div>`,
  );
}

export type Block = Words | Drawing;

export interface Sheet {
  color: Color;
  frame: Frame;
  blocks: readonly Block[];
  /** The one movement of the piece, as CSS over the ids of its blocks. */
  motion?: string;
}

export const SHEET_SECONDS = 7;
export const SHEET_STILL = 6;

/** Brings a block from this far to its place. */
export const arrives = (id: string, from: string, { at: start = 300, lasts = 900 } = {}) =>
  `#${id} { animation: arrives-${id} ${lasts}ms ${EASE_OUT} ${start}ms both; }
      @keyframes arrives-${id} { from { transform: ${from}; } to { transform: none; } }`;

const drawingHtml = ({ id, box, html }: Drawing) =>
  `<div id="${id}" class="drawing" style="${at(box)}">${html}</div>`;

export function sheetDocument(input: TemplateInput, sheet: Sheet, css = ""): string {
  const { color, frame, blocks, motion = "" } = sheet;
  const { library } = input.brand;
  const ink = INKS[color];
  const logo = picture(input, need(library.logos, `horizontal-${ink.logo}`, library), {
    ...{ id: "logo", box: frame.logo },
  });
  const stage = [...blocks, logo].map((block) =>
    block.kind === "words" ? wordsHtml(block) : drawingHtml(block),
  );
  return sceneDocument(input, canvasAt(input.format, 1), {
    seconds: SHEET_SECONDS,
    sky: COLORS[color],
    css: `#stage { color: ${COLORS[ink.text]}; }
      .words { text-wrap: balance; }
      .code svg { display: block; width: 100%; height: 100%; }
      ${css}
      ${motion}`,
    stage: stage.join("\n      "),
  });
}
