import type { CampaignFormat } from "@hackos/shared/campaign-render";
import {
  type Box,
  BUBBLE_PAD,
  editionTag,
  HEADLINE_LINE,
  headlineLines,
  headlineSize,
  headlineWidth,
  LOCKUP,
} from "../blocks/poster.js";
import { qrTarget } from "../blocks/qr.js";
import { fitSize, textWidth, wrappedLines } from "../blocks/text-fit.js";

/**
 * #1420: where everything goes in the information piece. The points are the windows of one
 * of A Coruña's glazed galleries, and their number and length decide the rest: the piece is
 * tried from its roomiest arrangement to its densest, and the first one whose points read
 * comfortably wins. What a short list does not need goes to the drawings above the cornice.
 */

export const MAX_ITEMS = 6;
export const DEFAULT_ILLUSTRATION = "lighthouse";
export const DEFAULT_SPEAKER = "emilia";

export interface Item {
  heading: string;
  detail: string;
  figure: string;
}

/** The points given, in order. One with only a detail or a figure still counts. */
export function itemsOf(fields: Record<string, string>): Item[] {
  return Array.from({ length: MAX_ITEMS }, (_, index) => ({
    heading: (fields[`item${index + 1}`] ?? "").trim(),
    detail: (fields[`item${index + 1}Detail`] ?? "").trim(),
    figure: (fields[`item${index + 1}Figure`] ?? "").trim(),
  })).filter(({ heading, detail, figure }) => heading || detail || figure);
}

/** Line heights and proportions of a window's text, all from the size of its detail. */
export const TEXT = { heading: 1.35, headingLine: 1.12, detailLine: 1.28, between: 0.2 } as const;
const DISC = 1.9;
const FIGURE = { beside: 1.9, above: 2.4, line: 1.05 } as const;
/** Detail sizes in pixels: comfortable to read, more so in the wide pieces, which are shown
 * smaller or seen from farther away; and the most a window asks for. */
const COMFORTABLE = { wide: 28, beside: 28, stack: 32 } as const;
const LARGEST = 42;
/** No text goes under this many pixels in the 1080 px formats. */
const SMALLEST = 20;

export interface Pane extends Box {
  textWidth: number;
}

export interface Grid {
  size: number;
  figure: { size: number; width: number; above: boolean };
  disc: number;
  pad: number;
  gap: number;
  panes: Pane[];
  /** The height at which the windows hold their text without looking empty. */
  enough: number;
}

const PANE_GAP = 10;
/** The windows are arched: their text keeps this far from the top. */
export const ARCH = 14;
export const ARCH_PAD = 8;

/** Every row as tall as the others; an odd last point takes its whole row. */
function paneBoxes(count: number, columns: number, area: Box): Box[] {
  const rows = Math.ceil(count / columns);
  const height = (area.height - (rows - 1) * PANE_GAP) / rows;
  const column = (area.width - (columns - 1) * PANE_GAP) / columns;
  return Array.from({ length: count }, (_, index) => {
    const alone = columns > 1 && index === count - 1 && index % columns === 0;
    return {
      left: area.left + (index % columns) * (column + PANE_GAP),
      top: area.top + Math.floor(index / columns) * (height + PANE_GAP),
      width: alone ? area.width : column,
      height,
    };
  });
}

/** The height a point's text takes in `room`, or infinity when a word does not fit. */
function textHeight(item: Item, size: number, room: number): number {
  const parts = [
    { font: "arvoBold", text: item.heading, size: size * TEXT.heading, line: TEXT.headingLine },
    { font: "interRegular", text: item.detail, size, line: TEXT.detailLine },
  ] as const;
  const drawn = parts.filter(({ text }) => text);
  let height = drawn.length > 1 ? size * TEXT.between : 0;
  for (const { font, text, size: at, line } of drawn) {
    if (text.split(/\s+/).some((word) => textWidth(font, word) * at > room)) return Infinity;
    height += wrappedLines(font, text, { size: at, room }) * at * line;
  }
  return height;
}

function gridAt(items: Item[], boxes: Box[], size: number, above: boolean): Grid | null {
  const figureSize = size * (above ? FIGURE.above : FIGURE.beside);
  const figureWidth =
    Math.max(...items.map((item) => textWidth("interBold", item.figure))) * figureSize;
  const pad = Math.max(18, size * 0.7);
  const gap = size * 0.6;
  const disc = size * DISC;
  const beside = figureWidth > 0 && !above ? figureWidth + gap : 0;
  let tallest = 0;
  const panes: Pane[] = [];
  for (const [index, box] of boxes.entries()) {
    const item = items[index] as Item;
    const room = box.width - 2 * pad - disc - gap - beside;
    const figureHeight = above && item.figure ? figureSize * FIGURE.line : 0;
    if (figureHeight > 0 && figureWidth > room) return null;
    const height =
      Math.max(disc, textHeight(item, size, room) + figureHeight) + size * 0.25 + ARCH_PAD;
    if (height > box.height) return null;
    tallest = Math.max(tallest, height);
    panes.push({ ...box, textWidth: room });
  }
  const rows = new Set(boxes.map(({ top }) => top)).size;
  return {
    size,
    figure: { size: figureSize, width: figureWidth, above },
    disc,
    pad,
    gap,
    panes,
    enough: rows * (tallest + size * 2.4) + (rows - 1) * PANE_GAP,
  };
}

/** The points at the largest size they fit in this many columns, their figures beside or above. */
function largestGrid(items: Item[], area: Box, max: number, columns: number): Grid {
  const boxes = paneBoxes(items.length, columns, area);
  for (let size = max; size > 1; size -= 0.5) {
    const grid = gridAt(items, boxes, size, false) ?? gridAt(items, boxes, size, true);
    if (grid) return grid;
  }
  throw new Error("The information template has no room for its points");
}

/** One column or two, whichever reads larger; a short list keeps one unless two gain a lot. */
export function fitGrid(items: Item[], area: Box, max: number): Grid {
  const one = largestGrid(items, area, max, 1);
  const two = largestGrid(items, area, max, 2);
  return one.size >= two.size * (items.length <= 3 ? 0.75 : 1) ? one : two;
}

export interface Facade {
  box: Box;
  /** The cornice, with its carved fans when they fit, cut from the gallery drawing. */
  top: Box;
  /** The row of small panes under the windows; no height in the denser pieces. */
  base: Box;
  grid: Grid;
}

/** Cuts of `gallery1`, as parts of its height: the cornice alone or with the fans, and the base. */
export const GALLERY = {
  ratio: 989.53 / 441.4,
  cornice: 0.052,
  fans: 0.19,
  base: { from: 0.748, to: 0.94 },
} as const;
const WALL = 18;

function facadeIn(items: Item[], box: Box, max: number, ornate: boolean): Facade {
  const full = box.width / GALLERY.ratio;
  const top = { ...box, height: full * (ornate ? GALLERY.fans : GALLERY.cornice) };
  const baseHeight = ornate ? full * (GALLERY.base.to - GALLERY.base.from) : 0;
  const base = { ...box, top: box.top + box.height - baseHeight, height: baseHeight };
  const inner = {
    left: box.left + 14 + WALL,
    top: top.top + top.height + WALL * 0.6,
    width: box.width - 2 * (14 + WALL),
    height: base.top - (ornate ? 0.4 : 1) * WALL - top.top - top.height - WALL * 0.6,
  };
  return { box, top, base, grid: fitGrid(items, inner, max) };
}

export type Arrangement = "wide" | "beside" | "stack";

type Drawings = "tall" | "low" | "lowest";

/** One way of laying the piece out: how large its fixed parts are, and what it leaves out. */
interface Way {
  arrangement: Arrangement;
  /** Of the scale at which the poster's parts have their usual size. */
  shrink: number;
  ornate: boolean;
  /** How much height the drawings over the cornice get. */
  drawings: Drawings;
}

/** What stands over the cornice; null for what this piece leaves out. */
export interface Scene {
  photo: Box | null;
  illustration: Box | null;
  /** Whoever says the headline. */
  speaker: Box | null;
  /** A gull that flies in the sky left between the others. */
  gull: Box | null;
}

export interface InformationLayout {
  arrangement: Arrangement;
  canvas: { width: number; height: number };
  scale: number;
  safe: Box;
  frame: Box;
  lockup: Box;
  tag: Box & { size: number };
  bubble: Box;
  headline: { size: number; lines: number };
  tailInset: number;
  facade: Facade;
  scene: Scene;
  lead: Box & { size: number };
  pill: Box;
  labelSize: number;
  qr: Box;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Where each drawing's ink is, as width over height. */
export const RATIOS: Readonly<Record<string, number>> = {
  lighthouse: 253.25 / 383.43,
  compass: 1,
  crab: 1145 / 554,
  shrimp: 642 / 359,
  seagull: 430.29 / 395.3,
};
export const SPEAKER_RATIOS: Readonly<Record<string, number>> = {
  emilia: 700 / 821,
  crab: 1145 / 554,
  shrimp: 642 / 359,
  octopus: 946 / 996,
  scallop: 531 / 486,
};
const speakerRatio = (fields: Record<string, string>) =>
  SPEAKER_RATIOS[fields.speaker ?? DEFAULT_SPEAKER] ?? 1;
export const LEAD_LINE = 1.36;
const PILL_HEIGHT = 107;
const MARGIN = 36;

interface Given {
  fields: Record<string, string>;
  items: Item[];
  /** The photo's width over its height; null without one. */
  photo: number | null;
}

/** The photo keeps its proportions; one that is almost a strip gets a mat above and below. */
const photoRatio = (ratio: number) => clamp(ratio, 0.7, 2);

/** How tall each one is in a place of this height; 0 for the ones left out. */
function castHeights(height: number, { fields, photo }: Given, arrangement: Arrangement) {
  const asked = fields.illustration !== undefined;
  const ratio = RATIOS[fields.illustration ?? DEFAULT_ILLUSTRATION] ?? 1;
  const drawing = Math.min(photo ? height * 0.7 : height, 520, 420 / ratio);
  // Beside the bubble there is only room for the photo and one more.
  const narrow = photo !== null && arrangement === "beside";
  const speaker =
    arrangement === "wide" || (narrow && asked)
      ? 0
      : Math.min(height - 40, 330, 330 / speakerRatio(fields));
  return {
    photo: photo ? height - 14 : 0,
    illustration: photo && !asked ? 0 : drawing,
    speaker,
  };
}

/** The gull flies in the widest gap, when the piece has no photo and no gull of its own. */
function flyingGull(place: Box, given: Given, left: number, right: number): Box | null {
  const width = Math.min(150, (right - left) * 0.42);
  if (given.photo || given.fields.illustration === "seagull" || right - left < 220) return null;
  const height = width / (RATIOS.seagull as number);
  return {
    left: (left + right - width) / 2,
    top: place.top + (place.height - height) * 0.35,
    width,
    height,
  };
}

/**
 * Photo, drawing and speaker in a row, standing on the cornice. All of them shrink together
 * when the row is wider than its place.
 */
function sceneIn(place: Box, given: Given, arrangement: Arrangement): Scene {
  const heights = castHeights(place.height, given, arrangement);
  const cast = [
    { height: heights.photo, ratio: photoRatio(given.photo ?? 1) },
    {
      height: heights.illustration,
      ratio: RATIOS[given.fields.illustration ?? DEFAULT_ILLUSTRATION] ?? 1,
    },
    { height: heights.speaker, ratio: speakerRatio(given.fields) },
  ];
  const drawn = cast.filter(({ height }) => height > 0);
  const total = drawn.reduce((sum, { height, ratio }) => sum + height * ratio, 0);
  const shrink = Math.min(1, (place.width - 28 * (drawn.length - 1)) / total);
  const free = place.width - total * shrink;
  const between = drawn.length > 1 ? free / (drawn.length - 1) : 0;
  // One alone stands at the far end, but a photo goes in the middle.
  let left = place.left;
  if (drawn.length === 1) left += given.photo ? free / 2 : free;
  const alone = left;
  const [photo, illustration, speaker] = cast.map(({ height: full, ratio }) => {
    if (full <= 0) return null;
    const height = full * shrink;
    const box = { left, top: place.top + place.height - height, width: height * ratio, height };
    left += box.width + between;
    return box;
  }) as [Box | null, Box | null, Box | null];
  if (photo) photo.top -= 10;
  const from = speaker && illustration ? illustration.left + illustration.width : place.left;
  const gull = flyingGull(place, given, from, speaker?.left ?? alone);
  return { photo, illustration, speaker, gull };
}

function headlineBubble(fields: Record<string, string>, at: Omit<Box, "height">) {
  const headline = fields.headline ?? "";
  const room = headlineWidth(at.width);
  const size = headlineSize(headline, room);
  const lines = headlineLines(headline, size, room);
  return {
    bubble: { ...at, height: lines * size * HEADLINE_LINE + 2 * BUBBLE_PAD },
    headline: { size, lines },
  };
}

function leadIn(text: string, box: Box): Box & { size: number } {
  let size = Math.min(
    40,
    ...text.split(/\s+/).map((word) => fitSize("interRegular", word, { max: 40, room: box.width })),
  );
  const height = (at: number) =>
    wrappedLines("interRegular", text, { size: at, room: box.width }) * at * LEAD_LINE;
  while (size > 1 && height(size) > box.height) size -= 0.5;
  return { ...box, size };
}

const hasPill = (fields: Record<string, string>) => Boolean(fields.cta ?? fields.infoLabel);

/** The words and the QR code in a row at the bottom, only as tall as what was given. */
function footer(fields: Record<string, string>, safe: Box, dense: boolean) {
  const left = safe.left + 48;
  const right = safe.left + safe.width - MARGIN;
  const bottom = safe.top + safe.height - MARGIN;
  const hasQr = qrTarget(fields) !== null;
  const pillHeight = hasPill(fields) ? PILL_HEIGHT : 0;
  const leadRoom = dense ? 98 : 128;
  const leadHeight = fields.lead ? leadRoom : 0;
  const words = pillHeight + leadHeight + (pillHeight && leadHeight ? 18 : 0);
  const side = hasQr ? Math.max(words, dense ? 260 : 280) : 0;
  const height = Math.max(words, side);
  const top = bottom - height;
  const qr = { left: right - side, top, width: side, height: side };
  const width = qr.left - left - (hasQr ? 36 : 12);
  const pill = {
    left,
    top: bottom - pillHeight,
    width: Math.min(width, 520),
    height: pillHeight,
  };
  const lead = {
    left,
    top,
    width,
    height: height - pillHeight - (pillHeight ? 18 : 0),
  };
  // Without words to share the row with, the address card is centered on the QR code.
  if (!fields.lead) pill.top = top + (height - pillHeight) / 2;
  return {
    lead: leadIn(fields.lead ?? "", lead),
    pill,
    qr,
    top: height > 0 ? top - 24 : bottom,
  };
}

/** Moves to the scene the height the windows do not need. */
function split(
  given: Given,
  area: Box,
  way: { scale: number; ornate: boolean; least: number; most: number },
) {
  const max = LARGEST / way.scale;
  const building = (scene: number) => ({
    ...area,
    top: area.top + scene,
    height: area.height - scene,
  });
  const first = facadeIn(given.items, building(way.least), max, way.ornate);
  const inner = first.grid.panes.reduce((low, pane) => Math.max(low, pane.top + pane.height), 0);
  const spare = inner - (first.grid.panes[0]?.top ?? 0) - first.grid.enough;
  if (spare <= 0) return { facade: first, scene: way.least };
  const scene = Math.min(way.most, way.least + spare);
  return { facade: facadeIn(given.items, building(scene), max, way.ornate), scene };
}

type Blocks = Omit<InformationLayout, "arrangement" | "canvas" | "scale" | "safe" | "labelSize">;

const frameOf = (safe: Box): Box => ({
  ...safe,
  top: safe.top + 68,
  height: safe.height - 68,
});

/** Text on the left with the speaker on the address card; the gallery takes the right. */
function wideBlocks(given: Given, safe: Box, scale: number, way: Way): Blocks {
  const { fields } = given;
  const right = safe.left + safe.width;
  const bottom = safe.top + safe.height - MARGIN;
  const left = safe.left + 58;
  const lockup = { left, top: safe.top, ...LOCKUP };
  const textRight = safe.left + 830;
  const { bubble, headline } = headlineBubble(fields, {
    left: safe.left + 28,
    top: safe.top + 156,
    width: textRight - safe.left - 28,
  });
  const under = bubble.top + bubble.height;
  // In a dense piece the address card needs the width more than the QR code does.
  const largest = way.shrink < 1 ? 268 : 360;
  const side = qrTarget(fields)
    ? clamp(bottom - under - (fields.lead ? 270 : 60), 250, largest)
    : 0;
  const qr = { left, top: bottom - side, width: side, height: side };
  const pillLeft = left + (side ? side + 24 : 0);
  const pillHeight = hasPill(fields) ? PILL_HEIGHT : 0;
  const pill = {
    left: pillLeft,
    top: bottom - pillHeight,
    width: Math.min(480, textRight - pillLeft),
    height: pillHeight,
  };
  const ratio = speakerRatio(fields);
  const speakerBottom = pill.top + (pillHeight ? 2 : 0);
  const speakerHeight = Math.min(400, 350 / ratio, speakerBottom - under - 44);
  const speaker = {
    left: textRight - 14 - speakerHeight * ratio,
    top: speakerBottom - speakerHeight,
    width: speakerHeight * ratio,
    height: speakerHeight,
  };
  const leadTop = under + 40;
  const lead = {
    left,
    top: leadTop,
    width: speaker.left - 20 - left,
    height: (side ? qr.top - 24 : pill.top - 24) - leadTop,
  };
  const area = {
    left: textRight + 30,
    top: safe.top + 116,
    width: right - 24 - textRight - 30,
    height: bottom - safe.top - 116,
  };
  const { facade, scene } = split(given, area, {
    scale,
    ornate: way.ornate,
    least: way.drawings === "tall" ? 310 : 190,
    most: 440,
  });
  const place = { left: area.left + 50, top: area.top, width: area.width - 100, height: scene };
  return {
    frame: frameOf(safe),
    lockup,
    tag: editionTag(fields.edition, lockup, right - 60),
    bubble,
    headline,
    tailInset: bubble.left + bubble.width - speaker.left - speaker.width * 0.05 + 40,
    facade,
    scene: { ...sceneIn(place, given, "wide"), speaker },
    lead: leadIn(fields.lead ?? "", lead),
    pill,
    qr,
  };
}

/** Beside the bubble the drawings already have its height; under it they need their own. */
function tallScene({ arrangement, drawings }: Way): number {
  if (arrangement === "beside") return 0;
  return { tall: 350, low: 230, lowest: 150 }[drawings];
}

/** Bubble, drawings and gallery one under the other; in shorter pieces, bubble and drawings share a row. */
function tallBlocks(given: Given, safe: Box, scale: number, way: Way): Blocks {
  const { fields } = given;
  const beside = way.arrangement === "beside";
  const right = safe.left + safe.width;
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  const { bubble, headline } = headlineBubble(fields, {
    left: safe.left + 28,
    top: safe.top + 156,
    width: beside ? safe.width * (given.photo ? 0.54 : 0.6) : safe.width - 56,
  });
  const under = bubble.top + bubble.height;
  const foot = footer(fields, safe, way.shrink < 0.9);
  const areaTop = under + (beside ? 44 : 10);
  const area = {
    left: safe.left + 24,
    top: areaTop,
    width: safe.width - 48,
    height: foot.top - areaTop,
  };
  const { facade, scene } = split(given, area, {
    scale,
    ornate: way.ornate,
    least: tallScene(way),
    most: beside ? 90 : 640,
  });
  const placeLeft = beside ? bubble.left + bubble.width + 24 : area.left + 60;
  const placeTop = beside ? safe.top + 128 : area.top;
  const place = {
    left: placeLeft,
    top: placeTop,
    width: right - (beside ? 48 : 90) - placeLeft,
    height: area.top + scene - placeTop,
  };
  const drawn = sceneIn(place, given, way.arrangement);
  return {
    frame: frameOf(safe),
    lockup,
    tag: editionTag(fields.edition, lockup, right),
    bubble,
    headline,
    tailInset: beside ? 95 : bubble.left + bubble.width - (drawn.speaker?.left ?? 0) + 60,
    facade,
    scene: drawn,
    lead: foot.lead,
    pill: foot.pill,
    qr: foot.qr,
  };
}

const SHRINKS = [1, 0.92, 0.85, 0.74];

/** From the roomiest to the densest. A photo keeps its height for as long as it can. */
function waysFor(ratio: number, photo: boolean): Way[] {
  const all = (arrangement: Arrangement, heights: Drawings[]) =>
    SHRINKS.flatMap((shrink) =>
      heights.flatMap((drawings) =>
        [true, false].map((ornate): Way => ({ arrangement, shrink, ornate, drawings })),
      ),
    );
  const way = (arrangement: Arrangement) =>
    photo
      ? [...all(arrangement, ["tall"]), ...all(arrangement, ["low", "lowest"])]
      : all(arrangement, ["tall", "low", "lowest"]);
  if (ratio > 1.5) return way("wide");
  return ratio > 0.9 ? way("beside") : [...way("stack"), ...way("beside")];
}

function layoutAs(format: CampaignFormat, given: Given, way: Way): InformationLayout {
  const { width, height, safe } = format;
  const across = width - safe.left - safe.right;
  const down = height - safe.top - safe.bottom;
  const base =
    way.arrangement === "wide"
      ? Math.min(across / 1796, down / 978)
      : Math.min(across / 1130, down / 1130);
  const scale = base * way.shrink;
  const area = {
    left: safe.left / scale,
    top: safe.top / scale,
    width: across / scale,
    height: down / scale,
  };
  return {
    arrangement: way.arrangement,
    canvas: { width: width / scale, height: height / scale },
    scale,
    safe: area,
    labelSize: Math.max(28, Math.ceil(SMALLEST / scale)),
    ...(way.arrangement === "wide"
      ? wideBlocks(given, area, scale, way)
      : tallBlocks(given, area, scale, way)),
  };
}

export function informationLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
  photo: { width: number; height: number } | null = null,
): InformationLayout {
  const given = { fields, items: itemsOf(fields), photo: photo && photo.width / photo.height };
  let best: InformationLayout | null = null;
  for (const way of waysFor(format.width / format.height, photo !== null)) {
    const layout = layoutAs(format, given, way);
    const size = layout.facade.grid.size * layout.scale;
    if (size >= COMFORTABLE[way.arrangement]) return layout;
    if (!best || size > best.facade.grid.size * best.scale) best = layout;
  }
  return best as InformationLayout;
}
