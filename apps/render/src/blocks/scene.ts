import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { escapeHtml, type TemplateInput } from "../templates/template.js";
import { type Box, POSTER, px } from "./poster.js";
import { fitSize, type MeasuredFont, wrappedLines } from "./text-fit.js";

/**
 * #1420: a canvas in design units scaled to the format, text measured to its box, and the
 * document of a piece.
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

const SCENE_CSS = `* { margin: 0; padding: 0; box-sizing: border-box; }
      #stage { position: absolute; left: 0; top: 0; transform-origin: 0 0; color: ${POSTER.ink};
        font-family: Inter, sans-serif; font-weight: 400; font-kerning: none; }
      #stage > *, .art { position: absolute; }
      .art { display: block; }`;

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
