import type { CampaignFormat } from "@hackos/shared/campaign-render";
import type { BrandStage } from "../brand/library.js";
import { escapeHtml, type TemplateInput } from "../templates/template.js";
import { at, type Box, img, need, POSTER, px } from "./poster.js";
import { fitSize, type MeasuredFont, wrappedLines } from "./text-fit.js";

/**
 * #1420: what the activity and countdown templates share around the poster's blocks: a
 * canvas in design units scaled to the format, text measured to its box, and the document.
 */

export interface Canvas {
  canvas: { width: number; height: number };
  scale: number;
  /** The format's safe zone, in design units. */
  safe: Box;
}

/** The canvas at `scale` pixels per design unit. */
export function canvasAt({ width, height, safe }: CampaignFormat, scale: number): Canvas {
  return {
    canvas: { width: width / scale, height: height / scale },
    scale,
    safe: {
      left: safe.left / scale,
      top: safe.top / scale,
      width: (width - safe.left - safe.right) / scale,
      height: (height - safe.top - safe.bottom) / scale,
    },
  };
}

export const safeSize = ({ width, height, safe }: CampaignFormat) => ({
  width: width - safe.left - safe.right,
  height: height - safe.top - safe.bottom,
});

export const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** A text with the size it is drawn at and the space it takes. */
export interface Fitted {
  text: string;
  size: number;
  lines: number;
  width: number;
  height: number;
}

interface Room {
  max: number;
  width: number;
  height: number;
  /** The line height, as a multiple of the size. */
  line: number;
  /** The most lines it may take, when the height allows more. */
  lines?: number;
}

/** The text at the largest size, up to `max`, that its room holds without cutting a word. */
export function fitText(
  font: MeasuredFont,
  text: string,
  { max, width, height, line, lines: most = Number.POSITIVE_INFINITY }: Room,
): Fitted {
  const words = text.split(/\s+/).filter(Boolean);
  // Boxes are drawn in whole units: measured any wider, a full line would wrap.
  const room = Math.floor(width);
  let size = Math.min(max, ...words.map((word) => fitSize(font, word, { max, room })));
  const linesAt = (at: number) => wrappedLines(font, text, { size: at, room });
  const fits = (at: number) => linesAt(at) <= Math.min(most, height / (at * line));
  while (size > 1 && !fits(size)) size -= 1;
  const lines = linesAt(size);
  return { text, size, lines, width: room, height: text ? lines * size * line : 0 };
}

/** A fitted text as an element; nothing when there is no text. */
export function textBlock(id: string, fitted: Fitted, { left, top }: Partial<Box> = {}): string {
  if (!fitted.text) return "";
  const place = left === undefined || top === undefined ? "" : `left:${px(left)};top:${px(top)};`;
  return `<div id="${id}" style="${place}width:${px(fitted.width)};font-size:${px(fitted.size)}">${escapeHtml(fitted.text)}</div>`;
}

type Art = "characters" | "illustrations";

/** A drawing in a box of its own, so the box can enter while the drawing sways. */
export function figure(brand: BrandStage, kind: Art, name: string, box: Box, id = name): string {
  const asset = need(brand.library[kind], name, brand.library);
  const inner = { left: 0, top: 0, width: box.width, height: box.height };
  return `<div id="${id}" class="figure" style="${at(box)}">${img(brand, asset, inner, `${id}-art`)}</div>`;
}

/** A Coruña's galleries along the bottom edge, behind everything. */
export function galleries(brand: BrandStage, { canvas }: Canvas): string {
  const asset = need(brand.library.illustrations, "gallery2", brand.library);
  const count = Math.max(1, Math.round(canvas.width / 900));
  const width = canvas.width / count;
  const height = (width * asset.height) / asset.width;
  return Array.from({ length: count }, (_, index) =>
    img(
      brand,
      asset,
      { left: index * width, top: canvas.height - height, width, height },
      `gallery-${index}`,
    ),
  ).join("");
}

const WINGBEAT = 0.5;

/**
 * A gull whose two drawings take turns, so it flies; it looks left unless `mirrored`. It
 * glides through the last beat, with the wings as in the first frame.
 */
export function flyingGull(
  brand: BrandStage,
  id: string,
  box: Box,
  { seconds, mirrored = false }: { seconds: number; mirrored?: boolean },
): string {
  const { illustrations } = brand.library;
  const inner = { left: 0, top: 0, width: box.width, height: box.height };
  const beats = `animation-iteration-count:${Math.round(seconds / WINGBEAT) - 1}`;
  const wing = (name: string, turn: string) =>
    `<div class="wings ${turn}" style="${beats}">${img(brand, need(illustrations, name, brand.library), inner, `${id}-${turn}`)}</div>`;
  return `<div id="${id}" class="figure${mirrored ? " mirrored" : ""}" style="${at(box)}">${wing("seagullWingsUp", "up")}${wing("seagullWingsDown", "down")}</div>`;
}

/** The size of the gull's box for a width. */
export const gullHeight = (width: number) => (width * 395.3) / 430.29;

const SCENE_CSS = `* { margin: 0; padding: 0; box-sizing: border-box; }
      #stage { position: absolute; left: 0; top: 0; transform-origin: 0 0; color: ${POSTER.ink};
        font-family: Inter, sans-serif; font-weight: 400; font-kerning: none; }
      #stage > *, .art, .figure, .wings { position: absolute; }
      .art { display: block; }
      .wings { inset: 0; }
      .mirrored { transform: scaleX(-1); }
      #lockup { background: ${POSTER.ink}; border-radius: 26px; }
      .card { background: ${POSTER.cream}; border: 3px solid ${POSTER.ink}; border-radius: 40px; }
      #qr-code svg { display: block; width: 100%; height: 100%; }
      .wings.up { animation: beat-up ${WINGBEAT}s step-end 0s 1 both; }
      .wings.down { animation: beat-down ${WINGBEAT}s step-end 0s 1 both; }
      @keyframes beat-up { 0% { opacity: 1; } 50% { opacity: 0; } 100% { opacity: 1; } }
      @keyframes beat-down { 0% { opacity: 0; } 50% { opacity: 1; } 100% { opacity: 0; } }`;

/** The whole composition: `sky` is the CSS background that reaches every edge. */
export function sceneDocument(
  { format, locale, brand }: TemplateInput,
  { canvas, scale }: Canvas,
  { seconds, sky, css, stage }: { seconds: number; sky: string; css: string; stage: string },
): string {
  const { width, height } = format;
  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <style>
      ${brand.fontFaces()}
      ${SCENE_CSS}
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${POSTER.sky}; }
      #sky { position: absolute; inset: 0; background: ${sky}; }
      ${css}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="${seconds}" data-width="${width}" data-height="${height}">
      <div id="sky" class="clip" data-start="0" data-duration="${seconds}" data-track-index="0"></div>
      <div id="piece" class="clip" data-start="0" data-duration="${seconds}" data-track-index="1"><div id="stage" style="width:${px(canvas.width)};height:${px(canvas.height)};transform:scale(${scale})">
      ${stage}
      </div></div>
    </div>
  </body>
</html>
`;
}
