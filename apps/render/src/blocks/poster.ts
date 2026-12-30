import type { BrandAsset, BrandLibrary, BrandStage } from "../brand/library.js";
import { shade, shadeOver } from "../brand/shades.js";
import { escapeHtml } from "../templates/template.js";
import { qrSvg } from "./qr.js";
import { fitLines, fitSize, textWidth, wrappedLines } from "./text-fit.js";

/**
 * #1420: the parts of the 2027 registration poster (`cartel-registro-16x9`) that every
 * HackUDC 2027 piece repeats: its colors, the lockup with the edition tag, the speech
 * bubble, the QR card and the address card. Boxes are in the units of the piece's own
 * canvas, which the template scales to the format.
 */

/** The poster's own colors, which follow the ones of the edition (#2138). */
export const POSTER = {
  ink: shade("ink"),
  cream: shade("cream"),
  sky: shade("sky"),
  skyTop: shade("skyTop"),
  red: shade("red"),
  yellow: shade("yellow"),
} as const;

const haze = (place: string, strength: number) =>
  `radial-gradient(${place}, ${shadeOver("skyTop", strength)} 0%, ${shadeOver("skyTop", 0)} 100%)`;
const HAZE = [
  haze("58% 34% at 12% 0%", 1),
  haze("46% 30% at 78% 2%", 0.85),
  haze("34% 30% at 100% 34%", 0.75),
].join(", ");

/** The sky of the 2027 pieces: light banks of cloud over a plain blue. */
export const OPEN_SKY = `${HAZE}, ${shade("skyPlain")}`;
/** A Coruña's galleries behind a piece: white enough to be seen, and its words still read. */
export const GALLERIES_OPACITY = 0.5;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const px = (value: number) => `${Math.round(value)}px`;
export const at = (box: Box) =>
  `left:${px(box.left)};top:${px(box.top)};width:${px(box.width)};height:${px(box.height)}`;

export function img(brand: BrandStage, asset: BrandAsset, box: Box, id: string, kind = "art") {
  const placed = brand.use(asset);
  return `<img id="${id}" class="${kind}" src="${placed.src}" style="${at(box)}" alt="" />`;
}

export function need<T>(assets: Readonly<Record<string, T>>, name: string, library: BrandLibrary) {
  const asset = assets[name];
  if (!asset) throw new Error(`${library.id} has no ${name}`);
  return asset;
}

/** Sizes of the poster's blocks, in the units of its 1920 × 1080 artboard. */
export const LOCKUP = { width: 618, height: 132 };
export const QR_CARD = { width: 516, height: 507 };
export const HEADLINE_LINE = 1.07;
export const BUBBLE_PAD = 46;
const HEADLINE_SIZE = 90;
const TAG_GAP = 32;
/** The edition tag: its notched ends, its text and the space between the letters. */
const TAG = { height: 56, padding: 84, size: 34, letterSpacing: 0.01 };
/** No word goes under this many pixels in the finished file. */
export const SMALLEST_TEXT = 20;
/** At a smaller scale than this the edition tag would: a short format gets a tighter canvas. */
export const LEAST_SCALE = SMALLEST_TEXT / TAG.size;
/** A small text's size in canvas units: its own, or what it takes to be read at this scale. */
export const legible = (size: number, scale: number) =>
  Math.max(size, Math.ceil(SMALLEST_TEXT / scale));
export const PILL_PADDING = 28;
const CTA_SIZE = 38;
const INFO_SIZE = 21;

/** As on the poster: the bubble and the 16:9 lead hold two lines. */
export const TWO_LINES = 2;

/** The headline's size: the poster's, shrunk until it takes two lines and no word is cut. */
export const headlineSize = (headline: string, lineWidth: number): number =>
  fitLines("arvoBold", headline.toUpperCase(), {
    max: HEADLINE_SIZE,
    room: lineWidth,
    lines: TWO_LINES,
  });

/** The headline's line width inside a bubble: the bubble less its sparkles. */
export const headlineWidth = (bubbleWidth: number) => bubbleWidth - 260;

export const headlineLines = (headline: string, size: number, room: number) =>
  wrappedLines("arvoBold", headline.toUpperCase(), { size, room });

/** The edition tag, shrunk to end before `right`. */
export function editionTag(edition: string | undefined, lockup: Box, right: number) {
  const left = lockup.left + lockup.width + TAG_GAP;
  const text = (edition ?? "").toUpperCase();
  const { letterSpacing } = TAG;
  const size = fitSize("interBold", text, {
    max: TAG.size,
    room: right - left - TAG.padding,
    letterSpacing,
  });
  const width = edition ? TAG.padding + size * textWidth("interBold", text, letterSpacing) : 0;
  return { left, top: lockup.top + 38, width, height: TAG.height, size };
}

/** The cream lockup on navy, with the red edition tag beside it when there is one. */
export function header(
  brand: BrandStage,
  edition: string | undefined,
  { lockup, tag }: { lockup: Box; tag: Box & { size: number } },
): string {
  const { library } = brand;
  const logoHeight = 80;
  const logo = need(library.logos, "horizontal-cream", library);
  const logoWidth = (logoHeight * logo.width) / logo.height;
  const editionSpan = edition
    ? `<span id="edition" style="left:${px(tag.left)};top:${px(tag.top)};font-size:${px(tag.size)}">${escapeHtml(edition)}</span>`
    : "";
  return `<div id="lockup" style="${at(lockup)}">${img(brand, logo, { left: (lockup.width - logoWidth) / 2, top: (lockup.height - logoHeight) / 2, width: logoWidth, height: logoHeight }, "logo")}</div>${editionSpan}`;
}

const SPARKS = '<path d="M9 5 37 17M1 29h39M9 53l28-12"/>';

/**
 * The speech bubble; its tail leaves the bottom edge `tailInset` before the right end, or there
 * is none when the piece has nobody for it to point at.
 */
export function bubble(
  headline: string,
  size: number,
  b: Box,
  tailInset: number | null = 115,
): string {
  const tail =
    tailInset === null
      ? ""
      : `<svg id="tail" viewBox="0 0 100 80" style="left:${px(b.left + b.width - tailInset)};top:${px(b.top + b.height - 34)};width:${px(100)};height:${px(84)}"><path d="M0 2 C30 30 60 50 95 80 C80 60 70 40 60 0 Z"/></svg>`;
  const sparkTop = b.top + b.height / 2 - 29;
  return `<div id="bubble" class="pop" style="${at(b)}">
        <svg class="spark" viewBox="0 0 41 58" style="left:46px;top:${px(sparkTop - b.top)}">${SPARKS}</svg>
        <h1 style="font-size:${px(size)}">${escapeHtml(headline)}</h1>
        <svg class="spark flip" viewBox="0 0 41 58" style="right:46px;top:${px(sparkTop - b.top)}">${SPARKS}</svg>
      </div>${tail}`;
}

/** The QR code on its cream card. */
export function qrCard(target: string, card: Box): string {
  // The card is already light, so two modules of quiet zone plus its margin scan well.
  const inset = (card.width * 16) / QR_CARD.width;
  const side = Math.min(card.width, card.height) - 2 * inset;
  const code = qrSvg(target, { color: POSTER.ink, quietZone: 2, shape: "rounded" });
  return `<div id="qr" class="card rise" style="${at(card)}"></div>
      <div id="qr-code" class="rise" style="${at({ left: card.left + (card.width - side) / 2, top: card.top + (card.height - side) / 2, width: side, height: side })}">${code}</div>`;
}

/**
 * The web address under its small label, or the label alone in the address's place, shrunk
 * to end `keepClear` before the card's right edge.
 */
export function addressCard(
  fields: Record<string, string>,
  box: Box,
  { keepClear = PILL_PADDING, labelSize = INFO_SIZE }: { keepClear?: number; labelSize?: number },
): string {
  const main = fields.cta || fields.infoLabel;
  if (!main) return "";
  const room = box.width - PILL_PADDING - keepClear;
  const size = fitSize("interBold", main, { max: CTA_SIZE, room });
  const label = fields.cta ? fields.infoLabel : undefined;
  const fitted = fitSize("interRegular", label ?? "", { max: labelSize, room });
  const labelSpan = label
    ? `<span id="info-label" style="font-size:${px(fitted)}">${escapeHtml(label)}</span>`
    : "";
  return `<div id="pill" class="slide" style="${at(box)}">${labelSpan}<span id="cta" style="font-size:${px(size)}">${escapeHtml(main)}</span></div>`;
}

/** The address card's place cut down to what its words take. */
export function huggedCard(
  fields: Record<string, string>,
  box: Box,
  labelSize: number,
  align: "left" | "center" | "right" = "left",
): Box {
  const words = Math.max(
    textWidth("interBold", fields.cta || fields.infoLabel || "") * CTA_SIZE,
    fields.cta ? textWidth("interRegular", fields.infoLabel ?? "") * labelSize : 0,
  );
  const width = Math.min(box.width, words + 2 * PILL_PADDING + 4);
  const share = { left: 0, center: 0.5, right: 1 }[align];
  return { ...box, width, left: box.left + (box.width - width) * share };
}

const TITLE_LINE = 1.08;

/** A headline without a bubble, as large as its box holds; the box shrinks to its lines. */
export function titleIn(headline: string, box: Box, max: number): Box & { size: number } {
  const text = headline.toUpperCase();
  // Boxes are drawn in whole units, so one can end up a little narrower than measured.
  const room = box.width - 2;
  let size = Math.min(
    max,
    ...text.split(/\s+/).map((word) => fitSize("arvoBold", word, { max, room })),
  );
  const height = () => wrappedLines("arvoBold", text, { size, room }) * size * TITLE_LINE;
  while (size > 1 && height() > box.height) size -= 1;
  return { ...box, height: height(), size };
}

export const title = (headline: string, box: Box & { size: number }): string =>
  `<h1 id="title" class="in" style="${at(box)};font-size:${px(box.size)}">${escapeHtml(headline)}</h1>`;

export const TITLE_CSS = `#title { font-family: Arvo, serif; font-weight: 700; line-height: ${TITLE_LINE}; text-transform: uppercase; }`;

/** The outline of the red edition tag, notched on the left and pointed on the right. */
export const TAG_OUTLINE =
  "polygon(0 0, calc(100% - 22px) 0, 100% 50%, calc(100% - 22px) 100%, 0 100%, 22px 50%)";

export const EDITION_CSS = `#edition { height: ${px(TAG.height)}; padding: 0 44px 0 40px; display: flex; align-items: center;
        background: ${POSTER.red}; color: ${POSTER.cream}; font: 700 34px/1 Inter, sans-serif;
        text-transform: uppercase; letter-spacing: 0.01em; white-space: nowrap;
        clip-path: ${TAG_OUTLINE}; }`;

export const BUBBLE_CSS = `#bubble { background: ${POSTER.cream}; border-radius: 999px; display: flex; align-items: center; justify-content: center; }
      #bubble h1 { font-weight: 700; font-family: Arvo, serif; line-height: ${HEADLINE_LINE}; text-transform: uppercase;
        text-align: center; max-width: calc(100% - 260px); }
      #tail { position: absolute; fill: ${POSTER.cream}; }
      .spark { position: absolute; width: 41px; height: 58px; fill: none; stroke: ${POSTER.sky}; stroke-width: 6; stroke-linecap: round; }
      .spark.flip { transform: scaleX(-1); }`;

export const ADDRESS_CSS = `#pill { background: ${POSTER.ink}; color: ${POSTER.cream}; border-radius: 30px; padding: 18px ${PILL_PADDING}px;
        display: flex; flex-direction: column; justify-content: center; gap: 4px; }
      #info-label { font: 400 21px/1.2 Inter, sans-serif; }
      #cta { font: 700 38px/1.1 Inter, sans-serif; white-space: nowrap; }
      #info-label { white-space: nowrap; }`;
