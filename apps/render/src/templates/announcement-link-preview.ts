import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { EASE_OUT, ENTRANCES, exitAndKeyframes, POP } from "../blocks/motion.js";
import { at, type Box, img, need, px, TAG_OUTLINE } from "../blocks/poster.js";
import { fitLines, fitSize, textWidth } from "../blocks/text-fit.js";
import { shade } from "../brand/shades.js";
import { escapeHtml, type TemplateInput } from "./template.js";

/**
 * #1420: the announcement as a link preview, a copy of the 2027 share images of
 * hackudc.com (`og-es` and `og-es-fechas`): the navy lockup with its edition tag over the
 * galleries of A Coruña, the headline, the navy ribbon with the date, Emilia, the shrimp
 * and the crab. A feed shows it about 500 px wide, so it holds few words and large ones.
 */

/** A piece's `#stage` and the CSS that goes with it. */
export interface Piece {
  stage: string;
  css: string;
}

/** Only link previews are wider than 16:9 (1.78): theirs is 1.91. */
export const isLinkPreview = ({ width, height }: CampaignFormat): boolean => width / height > 1.85;

/** The published images' width, and the unit of every size here. */
const CANVAS_WIDTH = 1200;
const LOGO = { width: 600, top: 104 };
const TAG = { height: 48, padding: 72, size: 29, letterSpacing: 0.01 };
const HEADLINE = { top: 204, height: 104, line: 1.05, oneLine: 76, twoLines: 49 };
const GALLERY = { left: 110, top: 322, width: 980 };
const RIBBON = { left: 130, width: 940, padding: 20, gap: 8 };
/** The ribbon's words end before the crab, which stands over its right end. */
const RIBBON_TEXT = { left: 205, width: 790 };
const MAIN = { size: 54, line: 1.15 };
const DETAIL = { size: 33, line: 1.25 };
/** Below this the details take a second row: 28 px is 12 px in a feed. */
const DETAIL_ONE_ROW = 28;
const EMILIA_HEIGHT = 150;
const CRAB = { left: 1010, height: 186 };
/** The organizer's mark on the crab's laptop, as fractions of the crab's box. */
const LAPTOP_MARK = { left: 0.51, top: 0.063, width: 0.348, height: 0.27 };
const SEAGULL = { left: 104, top: 96, width: 84 };
const SHRIMP_WIDTH = 150;
const BADGE = { left: 1062, width: 98 };

const SEPARATOR = ", ";

export interface RibbonText {
  main: { text: string; size: number };
  details: { rows: string[]; size: number };
}

const detailSize = (row: string) =>
  fitSize("interSemibold", row, { max: DETAIL.size, room: RIBBON_TEXT.width });

/** One row while it stays readable, or the two rows that can be set largest. */
function detailRows(items: string[]): RibbonText["details"] {
  const options = items.map((_, index) => {
    const rows = [items.slice(0, index), items.slice(index)]
      .filter((row) => row.length > 0)
      .map((row) => row.join(SEPARATOR));
    return { rows, size: Math.min(...rows.map(detailSize)) };
  });
  const [oneRow, ...twoRows] = options;
  if (!oneRow) return { rows: [], size: 0 };
  if (oneRow.size >= DETAIL_ONE_ROW) return oneRow;
  return twoRows.reduce((best, option) => (option.size > best.size ? option : best), oneRow);
}

/**
 * The ribbon leads with the date, or with the next fact when there is none, and sets the
 * others under it. Null without facts: the galleries then show whole, as in `og-es`.
 */
export function ribbonText(fields: Readonly<Record<string, string>>): RibbonText | null {
  const [main, ...others] = [fields.dates, fields.place, fields.people, fields.duration].filter(
    (value): value is string => Boolean(value),
  );
  if (!main) return null;
  const size = fitSize("interBold", main, { max: MAIN.size, room: RIBBON_TEXT.width });
  return { main: { text: main, size }, details: detailRows(others) };
}

export interface LinkPreviewLayout {
  scale: number;
  height: number;
  safe: Box;
  logo: Box;
  tag: Box & { size: number };
  headline: Box & { size: number };
  gallery: Box;
  ribbon: (Box & { text: RibbonText }) | null;
  /** Where the ribbon's words can go. */
  ribbonText: Box | null;
  emilia: Box;
  shrimp: Box;
  crab: Box;
  seagull: Box;
  badge: Box;
}

/** One line or two, whichever sets the headline larger. */
function headlineSize(headline: string, room: number): number {
  const one = fitSize("arvoBold", headline, { max: HEADLINE.oneLine, room });
  const two = fitLines("arvoBold", headline, { max: HEADLINE.twoLines, room, lines: 2 });
  return Math.max(one, two);
}

function editionTag(edition: string | undefined, top: number, right: number) {
  const text = (edition ?? "").toUpperCase();
  const { letterSpacing, padding, height } = TAG;
  const room = LOGO.width - padding;
  const size = fitSize("interBold", text, { max: TAG.size, room, letterSpacing });
  const width = text ? Math.ceil(padding + size * textWidth("interBold", text, letterSpacing)) : 0;
  return { left: right - width, top, width, height, size };
}

function ribbonBox(text: RibbonText, bottom: number) {
  const { main, details } = text;
  const height =
    2 * RIBBON.padding +
    main.size * MAIN.line +
    (details.rows.length > 0 ? RIBBON.gap : 0) +
    details.rows.length * details.size * DETAIL.line;
  return { left: RIBBON.left, top: bottom - height, width: RIBBON.width, height, text };
}

const sized = (left: number, bottom: number, width: number, height: number): Box => ({
  left,
  top: bottom - height,
  width,
  height,
});

export function linkPreviewLayout(
  format: CampaignFormat,
  fields: Readonly<Record<string, string>>,
): LinkPreviewLayout {
  const scale = format.width / CANVAS_WIDTH;
  const height = format.height / scale;
  const safe = {
    left: format.safe.left / scale,
    top: format.safe.top / scale,
    width: (format.width - format.safe.left - format.safe.right) / scale,
    height: (format.height - format.safe.top - format.safe.bottom) / scale,
  };
  const bottom = safe.top + safe.height;
  const logo = {
    left: (CANVAS_WIDTH - LOGO.width) / 2,
    top: LOGO.top,
    width: LOGO.width,
    height: (LOGO.width * 306.68) / 2004.75,
  };
  const text = ribbonText(fields);
  const ribbon = text ? ribbonBox(text, bottom) : null;
  // The cast stands on the ribbon, or on the ground when there is none.
  const floor = ribbon ? ribbon.top + 3 : bottom + 24;
  const emiliaHeight = Math.min(EMILIA_HEIGHT, floor - HEADLINE.top - HEADLINE.height + 8);
  const shrimpWidth = (SHRIMP_WIDTH * emiliaHeight) / EMILIA_HEIGHT;
  return {
    scale,
    height,
    safe,
    logo,
    tag: editionTag(fields.edition, safe.top, logo.left + logo.width),
    headline: {
      left: safe.left,
      top: HEADLINE.top,
      width: safe.width,
      height: HEADLINE.height,
      size: headlineSize(fields.headline ?? "", safe.width),
    },
    gallery: { ...GALLERY, height: (GALLERY.width * 441.4) / 989.53 },
    ribbon,
    ribbonText: ribbon && { ...RIBBON_TEXT, top: ribbon.top, height: ribbon.height },
    emilia: sized(195, floor, (emiliaHeight * 1363) / 1600, emiliaHeight),
    shrimp: sized(820, floor + 5, shrimpWidth, (shrimpWidth * 359) / 642),
    crab: sized(CRAB.left, height - 4, (CRAB.height * 730) / 901, CRAB.height),
    seagull: { ...SEAGULL, height: (SEAGULL.width * 395.3) / 430.29 },
    badge: { left: BADGE.left, top: 0, width: BADGE.width, height: (BADGE.width * 688) / 392.79 },
  };
}

/** The ribbon's outline: the front panel and, a little lower, its notched ends. */
function ribbonPath({ width, height }: Box): string {
  const end = 51;
  const drop = 14;
  return (
    `M${end} 0H${width - end}V${drop}H${width}L${width - 20} ${(height + drop) / 2}` +
    `L${width} ${height}H0L20 ${(height + drop) / 2}L0 ${drop}H${end}Z`
  );
}

function ribbon(layout: LinkPreviewLayout): string {
  const box = layout.ribbon;
  if (!box) return "";
  const { main, details } = box.text;
  const rows = details.rows
    .map((row) => `<p style="font-size:${px(details.size)}">${escapeHtml(row)}</p>`)
    .join("");
  const inset = `left:${px(RIBBON_TEXT.left - box.left)};width:${px(RIBBON_TEXT.width)}`;
  return `<div id="ribbon" class="rise" style="${at(box)}">
        <svg viewBox="0 0 ${box.width} ${box.height}" aria-hidden="true"><path d="${ribbonPath(box)}"/></svg>
        <div id="ribbon-text" style="${inset}"><strong style="font-size:${px(main.size)}">${escapeHtml(main.text)}</strong>${rows}</div>
      </div>`;
}

function styles(input: TemplateInput, layout: LinkPreviewLayout, exitAt: number): string {
  const { brand, format } = input;
  const [sky, cream, navy] = [shade("skyPlain"), shade("paper"), shade("navy")];
  const red = shade("red");
  return `
      ${brand.fontFaces()}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${format.width}px; height: ${format.height}px; overflow: hidden; background: ${sky}; }
      #sky { position: absolute; inset: 0; background: linear-gradient(180deg, ${sky} 45%, ${cream} 100%); }
      #stage { position: absolute; left: 0; top: 0; width: ${CANVAS_WIDTH}px; height: ${px(layout.height)};
        transform: scale(${layout.scale}); transform-origin: 0 0; color: ${navy}; font-family: Inter, sans-serif; }
      #stage > * { position: absolute; }
      .art { display: block; }
      #emilia-wrap img, #crab-wrap img { position: absolute; }
      #ground { left: 0; right: 0; top: 380px; bottom: 0; background: linear-gradient(180deg, ${shade("paperClear")}, ${cream} 92%); }
      #edition { display: flex; align-items: center; justify-content: center; background: ${red}; color: ${cream};
        font-weight: 700; line-height: 1; text-transform: uppercase; letter-spacing: ${TAG.letterSpacing}em;
        white-space: nowrap; clip-path: ${TAG_OUTLINE}; }
      #headline { display: flex; align-items: center; justify-content: center; text-align: center; text-wrap: balance;
        font-family: Arvo, Inter, serif; font-weight: 700; line-height: ${HEADLINE.line}; }
      #ribbon svg { display: block; width: 100%; height: 100%; fill: ${navy}; }
      #ribbon-text { position: absolute; top: 0; bottom: 0; display: flex; flex-direction: column; align-items: center;
        justify-content: center; color: ${cream}; white-space: nowrap; }
      #ribbon-text strong { font-weight: 700; line-height: ${MAIN.line}; margin-bottom: ${layout.ribbon?.text.details.rows.length ? RIBBON.gap : 0}px; }
      #ribbon-text p { font-weight: 600; line-height: ${DETAIL.line}; }
      /* Inter's kerning widens some pairs, and these end where they were measured. */
      #edition, #ribbon-text { font-kerning: none; }
      ${ENTRANCES}
      #logo { animation: fall 700ms ${EASE_OUT} both; }
      #edition { animation: slide 700ms ${EASE_OUT} 200ms both; }
      #headline { transform-origin: 50% 50%; }
      #shrimp { animation: perch 800ms ${POP} 900ms both; }
      #crab-wrap { animation: rise 800ms ${EASE_OUT} 700ms both; }
      #emilia-wrap { transform-origin: 40% 100%; animation: fade 600ms linear 500ms both, sway 2.8s ease-in-out 1.6s 2; }
      #emilia { transform: scaleX(-1); }
      #seagull { animation: slide 900ms ${EASE_OUT} 400ms both; }
      ${exitAndKeyframes(exitAt)}`;
}

/** The badge of the league, if the piece brings one: whole, and hanging from the top edge (#2138). */
export function badge({ brand, images }: TemplateInput, box: Box): string {
  const asset = images.badge;
  if (!asset) return "";
  const scale = Math.min(box.width / asset.width, box.height / asset.height);
  const [width, height] = [asset.width * scale, asset.height * scale];
  const left = box.left + box.width - width;
  return img(brand, asset, { left, top: box.top, width, height }, "badge");
}

/** A box inside another's, for art that moves with its own animation. */
const within = ({ width, height }: Box): Box => ({ left: 0, top: 0, width, height });

export function linkPreviewPiece(input: TemplateInput, exitAt: number): Piece {
  const { brand, fields, format } = input;
  const { logos, organizer, illustrations, characters } = brand.library;
  const layout = linkPreviewLayout(format, fields);
  const art = (assets: typeof logos, name: string, box: Box, id: string) =>
    img(brand, need(assets, name, brand.library), box, id);
  const { crab } = layout;
  const mark = {
    left: crab.width * LAPTOP_MARK.left,
    top: crab.height * LAPTOP_MARK.top,
    width: crab.width * LAPTOP_MARK.width,
    height: crab.height * LAPTOP_MARK.height,
  };
  const tag = fields.edition
    ? `<span id="edition" style="${at(layout.tag)};font-size:${px(layout.tag.size)}">${escapeHtml(fields.edition)}</span>`
    : "";
  const stage = `<div id="stage">
      ${art(illustrations, "gallery1", layout.gallery, "gallery")}
      <div id="ground"></div>
      ${art(logos, "horizontal-navy", layout.logo, "logo")}
      ${tag}
      <h1 id="headline" class="pop" style="${at(layout.headline)};font-size:${px(layout.headline.size)}">${escapeHtml(fields.headline ?? "")}</h1>
      ${ribbon(layout)}
      <div id="emilia-wrap" style="${at(layout.emilia)}">${art(characters, "emiliaKick", within(layout.emilia), "emilia")}</div>
      ${art(characters, "shrimp", layout.shrimp, "shrimp")}
      <div id="crab-wrap" style="${at(crab)}">${art(characters, "crabLaptop", within(crab), "crab")}${art(organizer, "logoCream", mark, "laptop-mark")}</div>
      ${art(illustrations, "seagullWingsUp", layout.seagull, "seagull")}
      ${badge(input, layout.badge)}
    </div>`;
  return { stage, css: styles(input, layout, exitAt) };
}
