import type { CampaignFormat } from "@hackos/shared/campaign-render";
import {
  type Box,
  editionTag,
  huggedCard,
  LEAST_SCALE,
  LOCKUP,
  legible,
  SMALLEST_TEXT,
  titleIn,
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

type Drawings = "tall" | "low" | "lowest" | "none";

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
}

export interface InformationLayout {
  /** The points as this piece shows them. */
  items: Item[];
  arrangement: Arrangement;
  canvas: { width: number; height: number };
  scale: number;
  safe: Box;
  frame: Box;
  lockup: Box;
  tag: Box & { size: number };
  title: Box & { size: number };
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
  bus: 1200 / 662,
};
const TITLE_SIZE = 150;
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

/**
 * Photo and drawing in a row, standing on the cornice. Both shrink together when the row is
 * wider than its place, and one alone goes to the far end beside the title, or else centered.
 */
function sceneIn(place: Box, { fields, photo }: Given, arrangement: Arrangement): Scene {
  const asked = fields.illustration !== undefined;
  const ratio = RATIOS[fields.illustration ?? DEFAULT_ILLUSTRATION] ?? 1;
  const drawing = Math.min(photo ? place.height * 0.7 : place.height, 520, 720 / ratio);
  const cast = [
    { height: photo ? place.height - 14 : 0, ratio: photoRatio(photo ?? 1) },
    { height: photo && !asked ? 0 : drawing, ratio },
  ];
  const drawn = cast.filter(({ height }) => height > 0);
  const total = drawn.reduce((sum, { height, ratio: each }) => sum + height * each, 0);
  const shrink = Math.min(1, (place.width - 28 * (drawn.length - 1)) / total);
  const free = place.width - total * shrink;
  let left = place.left;
  if (drawn.length === 1) left += photo || arrangement === "stack" ? free / 2 : free;
  const [first = null, illustration = null] = cast.map(({ height: full, ratio: each }) => {
    if (full <= 0) return null;
    const height = full * shrink;
    const box = { left, top: place.top + place.height - height, width: height * each, height };
    left += box.width + free;
    return box;
  });
  if (first) first.top -= 10;
  return { photo: first, illustration };
}

const leadLines = (text: string, size: number, room: number) =>
  wrappedLines("interRegular", text, { size, room }) * size * LEAD_LINE;

function leadIn(text: string, box: Box): Box & { size: number } {
  let size = Math.min(
    40,
    ...text.split(/\s+/).map((word) => fitSize("interRegular", word, { max: 40, room: box.width })),
  );
  while (size > 1 && leadLines(text, size, box.width) > box.height) size -= 0.5;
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

type Blocks = Omit<
  InformationLayout,
  "items" | "arrangement" | "canvas" | "scale" | "safe" | "labelSize"
>;

const frameOf = (safe: Box): Box => ({
  ...safe,
  top: safe.top + 68,
  height: safe.height - 68,
});

/** Words on the left over the QR code and the address; the gallery takes the right. */
const LEAD_GAPS = { above: 40, under: 24 };
const QR_LEAST = 250;

function wideBlocks(given: Given, safe: Box, scale: number, way: Way): Blocks {
  const { fields } = given;
  const right = safe.left + safe.width;
  const bottom = safe.top + safe.height - MARGIN;
  const left = safe.left + 58;
  const lockup = { left, top: safe.top, ...LOCKUP };
  const textRight = safe.left + 830;
  const leadWidth = textRight - 20 - left;
  const hasQr = qrTarget(fields) !== null;
  const leadLeast = fields.lead
    ? leadLines(fields.lead, legible(0, scale), leadWidth) + LEAD_GAPS.above + LEAD_GAPS.under
    : 0;
  const footLeast = hasQr ? QR_LEAST : hasPill(fields) ? PILL_HEIGHT : 0;
  const titleTop = safe.top + 170;
  const title = titleIn(
    fields.headline ?? "",
    {
      left: safe.left + 52,
      top: titleTop,
      width: textRight - safe.left - 76,
      height: Math.min(330, bottom - footLeast - leadLeast - titleTop),
    },
    TITLE_SIZE,
  );
  const under = title.top + title.height;
  // In a dense piece the address card needs the width more than the QR code does.
  const largest = way.shrink < 1 ? 268 : 360;
  const side = hasQr ? clamp(bottom - under - (fields.lead ? 270 : 60), QR_LEAST, largest) : 0;
  const qr = { left, top: bottom - side, width: side, height: side };
  const pillLeft = left + (side ? side + 24 : 0);
  const pillHeight = hasPill(fields) ? PILL_HEIGHT : 0;
  const pill = {
    left: pillLeft,
    top: bottom - pillHeight,
    width: Math.min(480, textRight - pillLeft),
    height: pillHeight,
  };
  const leadTop = under + LEAD_GAPS.above;
  const lead = {
    left,
    top: leadTop,
    width: leadWidth,
    height: Math.min(200, (side ? qr.top : pill.top) - LEAD_GAPS.under - leadTop),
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
    least: { tall: 310, low: 190, lowest: 190, none: 0 }[way.drawings],
    most: 440,
  });
  const place = { left: area.left + 50, top: area.top, width: area.width - 100, height: scene };
  return {
    frame: frameOf(safe),
    lockup,
    tag: editionTag(fields.edition, lockup, right - 60),
    title,
    facade,
    scene: sceneIn(place, given, "wide"),
    lead: leadIn(fields.lead ?? "", lead),
    pill,
    qr,
  };
}

/** Beside the title the drawings already have its height; under it they need their own. */
function tallScene({ arrangement, drawings }: Way): number {
  if (arrangement === "beside") return 0;
  return { tall: 350, low: 230, lowest: 150, none: 0 }[drawings];
}

/** Title, drawings and gallery one under the other; in shorter pieces, title and drawings share a row. */
function tallBlocks(given: Given, safe: Box, scale: number, way: Way): Blocks {
  const { fields } = given;
  const beside = way.arrangement === "beside";
  const right = safe.left + safe.width;
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  const title = titleIn(
    fields.headline ?? "",
    {
      left: safe.left + 52,
      top: safe.top + 170,
      width: beside ? safe.width * 0.52 - 48 : safe.width - 104,
      // The more points there are, the more of the height they need.
      height: beside ? 270 - 30 * Math.max(0, given.items.length - 3) : 150,
    },
    TITLE_SIZE,
  );
  const under = title.top + title.height;
  const foot = footer(fields, safe, way.shrink < 0.9);
  const areaTop = under + (beside ? 44 : 40);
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
  const placeLeft = beside ? title.left + title.width + 48 : area.left + 60;
  const placeTop = beside ? safe.top + 128 : area.top;
  const place = {
    left: placeLeft,
    top: placeTop,
    width: right - (beside ? 48 : 90) - placeLeft,
    height: area.top + scene - placeTop,
  };
  return {
    frame: frameOf(safe),
    lockup,
    tag: editionTag(fields.edition, lockup, right),
    title,
    facade,
    scene: sceneIn(place, given, way.arrangement),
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
  const scale = Math.max(LEAST_SCALE, base * way.shrink);
  const area = {
    left: safe.left / scale,
    top: safe.top / scale,
    width: across / scale,
    height: down / scale,
  };
  const labelSize = legible(28, scale);
  const blocks =
    way.arrangement === "wide"
      ? wideBlocks(given, area, scale, way)
      : tallBlocks(given, area, scale, way);
  return {
    items: given.items,
    arrangement: way.arrangement,
    canvas: { width: width / scale, height: height / scale },
    scale,
    safe: area,
    labelSize,
    ...blocks,
    pill: huggedCard(given.fields, blocks.pill, labelSize),
  };
}

const detailSize = ({ facade, scale }: InformationLayout) => facade.grid.size * scale;

function roomiest(format: CampaignFormat, given: Given, ways: Way[]): InformationLayout {
  let best: InformationLayout | null = null;
  for (const way of ways) {
    const layout = layoutAs(format, given, way);
    if (detailSize(layout) >= COMFORTABLE[way.arrangement]) return layout;
    if (!best || detailSize(layout) > detailSize(best)) best = layout;
  }
  return best as InformationLayout;
}

/**
 * A link preview is short. When its points would be too small to read it gives up the drawing,
 * and when that is not enough, their details.
 */
export function informationLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
  photo: { width: number; height: number } | null = null,
): InformationLayout {
  const items = itemsOf(fields);
  const given = { fields, items, photo: photo && photo.width / photo.height };
  const ways = waysFor(format.width / format.height, photo !== null);
  const whole = roomiest(format, given, ways);
  if (detailSize(whole) >= SMALLEST_TEXT) return whole;
  const plain: Way[] = photo
    ? []
    : ways.map((way) => ({ ...way, ornate: false, drawings: "none" }));
  const undrawn = photo ? whole : roomiest(format, given, plain);
  if (detailSize(undrawn) >= SMALLEST_TEXT) return undrawn;
  const headings = items.map((item) => (item.heading ? { ...item, detail: "" } : item));
  return roomiest(format, { ...given, items: headings }, [...ways, ...plain]);
}
