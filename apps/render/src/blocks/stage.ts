import type { CampaignFormat } from "@hackos/shared/campaign-render";
import type { Language } from "@hackos/shared/locale";
import type { BrandStage } from "../brand/library.js";
import { at, type Box, img, LEAST_SCALE, need, POSTER, px } from "./poster.js";
import { fitSize, type MeasuredFont, wrappedLines } from "./text-fit.js";

/**
 * #1420: the scene around a piece's own blocks: the canvas scaled to the format, the sky
 * with A Coruña's galleries, the characters and the page HyperFrames plays.
 */

export type Arrangement = "wide" | "side" | "stack";

/** By shape, so a format that does not exist yet gets a layout too. */
export function arrangementOf({ width, height }: CampaignFormat): Arrangement {
  const ratio = width / height;
  if (ratio > 1.5) return "wide";
  return ratio > 0.9 ? "side" : "stack";
}

export interface Scene {
  arrangement: Arrangement;
  scale: number;
  canvas: { width: number; height: number };
  safe: Box;
}

/** The safe zone in canvas units: 972 high when wide, `across` wide otherwise. */
export function sceneOf(format: CampaignFormat, across: Record<"side" | "stack", number>): Scene {
  const { width, height, safe } = format;
  const arrangement = arrangementOf(format);
  const safeWidth = width - safe.left - safe.right;
  const safeHeight = height - safe.top - safe.bottom;
  const scale =
    arrangement === "wide"
      ? Math.max(LEAST_SCALE, Math.min(safeWidth / 1728, safeHeight / 972))
      : safeWidth / across[arrangement];
  return {
    arrangement,
    scale,
    canvas: { width: width / scale, height: height / scale },
    safe: {
      left: safe.left / scale,
      top: safe.top / scale,
      width: safeWidth / scale,
      height: safeHeight / scale,
    },
  };
}

export interface TextStyle {
  font: MeasuredFont;
  max: number;
  lineHeight: number;
}

/** Boxes are drawn in whole units, so one can end up this much narrower than measured. */
const ROUNDING = 2;

export const linesHeight = (text: string, size: number, width: number, style: TextStyle) =>
  wrappedLines(style.font, text, { size, room: width - ROUNDING }) * size * style.lineHeight;

/** The largest size at which the text fits the box, on as many lines as it needs. */
export function fitBox(
  text: string,
  box: { width: number; height: number },
  style: TextStyle,
): number {
  const { font, max } = style;
  const room = box.width - ROUNDING;
  const words = text.split(/\s+/).filter(Boolean);
  let size = Math.min(max, ...words.map((word) => fitSize(font, word, { max, room })));
  while (size > 1 && linesHeight(text, size, box.width, style) > box.height) size -= 1;
  return size;
}

/** The galleries in white along the bottom edge. */
export function galleries(brand: BrandStage, canvas: Scene["canvas"]): string {
  const asset = need(brand.library.illustrations, "gallery1", brand.library);
  const count = Math.max(1, Math.round(canvas.width / 1000));
  const width = canvas.width / count;
  const height = (width * asset.height) / asset.width;
  const top = canvas.height - height;
  return Array.from({ length: count }, (_, index) =>
    img(brand, asset, { left: index * width, top, width, height }, `gallery-${index}`),
  ).join("");
}

export function character(brand: BrandStage, name: string, box: Box): string {
  const asset = need(brand.library.characters, name, brand.library);
  const whole = { left: 0, top: 0, width: box.width, height: box.height };
  return `<div id="${name}" class="character" style="${at(box)}">${img(brand, asset, whole, `${name}-art`)}</div>`;
}

export function page(
  { format, locale, brand }: { format: CampaignFormat; locale: Language; brand: BrandStage },
  scene: Scene,
  { duration, css, stage }: { duration: number; css: string; stage: string },
): string {
  const { width, height } = format;
  const { canvas, scale } = scene;
  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <style>
      ${brand.fontFaces()}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${POSTER.sky}; }
      #sky { position: absolute; inset: 0; background: linear-gradient(180deg, ${POSTER.skyTop} 0%, ${POSTER.sky} 100%); }
      #stage { position: absolute; left: 0; top: 0; width: ${px(canvas.width)}; height: ${px(canvas.height)};
        transform: scale(${scale}); transform-origin: 0 0; color: ${POSTER.ink}; font-family: Inter, sans-serif; }
      #stage > * { position: absolute; }
      .art { display: block; position: absolute; }
      #lockup { background: ${POSTER.ink}; border-radius: 26px; }
      ${css}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="${duration}" data-width="${width}" data-height="${height}">
      <div id="sky" class="clip" data-start="0" data-duration="${duration}" data-track-index="0"></div>
      <div id="piece" class="clip" data-start="0" data-duration="${duration}" data-track-index="1"><div id="stage">${stage}</div></div>
    </div>
  </body>
</html>
`;
}
