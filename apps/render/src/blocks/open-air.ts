import type { CampaignFormat } from "@hackos/shared/campaign-render";
import type { BrandStage } from "../brand/library.js";
import { shade } from "../brand/shades.js";
import { escapeHtml } from "../templates/template.js";
import { at, type Box, img, LEAST_SCALE, need, px } from "./poster.js";
import { type Canvas, canvasAt, safeSize } from "./scene.js";
import { fitSize, textWidth } from "./text-fit.js";

/**
 * #1420: the look of the waitlist posts of 2027: no frame and no cards, the logo straight on the
 * sky with the pointed edition tag over its end, centered words and the white galleries below.
 */

/** Only the tag and the galleries can go past these: 920 units across, or 780 high when wide. */
export function openCanvas(format: CampaignFormat): Canvas & { isWide: boolean } {
  const isWide = format.width / format.height > 1.5;
  const { width, height } = safeSize(format);
  return {
    ...canvasAt(format, isWide ? Math.max(LEAST_SCALE, height / 780) : width / 920),
    isWide,
  };
}

const LOGO_RATIO = 2004.75 / 306.68;
const TAG = { ratio: 0.4, size: 0.52, start: 0.42, end: 0.7, past: 0.028 };

export interface Masthead {
  logo: Box;
  tag: (Box & { size: number }) | null;
  /** The whole of it, tag included. */
  box: Box;
}

/** The logo `width` wide with the tag standing on its right end. */
export function masthead(
  edition: string | undefined,
  { left, top, width }: Omit<Box, "height">,
): Masthead {
  const logoWidth = edition ? width / (1 + TAG.past) : width;
  const logoHeight = logoWidth / LOGO_RATIO;
  const tagHeight = logoHeight * TAG.ratio;
  const gap = edition ? tagHeight * 1.16 : 0;
  const logo = { left, top: top + gap, width: logoWidth, height: logoHeight };
  const box = { left, top, width, height: gap + logoHeight };
  if (!edition) return { logo, tag: null, box };
  const padding = (TAG.start + TAG.end) * tagHeight;
  const size = fitSize("interBold", edition, {
    max: tagHeight * TAG.size,
    room: width * 0.62 - padding,
  });
  const tagWidth = textWidth("interBold", edition) * size + padding + 2;
  return {
    logo,
    tag: { left: left + width - tagWidth, top, width: tagWidth, height: tagHeight, size },
    box,
  };
}

export function mastheadHtml(
  brand: BrandStage,
  edition: string | undefined,
  { logo, tag }: Masthead,
  color: "navy" | "cream" = "navy",
  tagColor = shade("red"),
): string {
  const asset = need(brand.library.logos, `horizontal-${color}`, brand.library);
  const label =
    tag && edition
      ? `<div id="edition" style="${at(tag)};background:${tagColor};font-size:${px(tag.size)};padding:0 ${px(tag.height * TAG.end)} 0 ${px(tag.height * TAG.start)}">${escapeHtml(edition)}</div>`
      : "";
  return `${img(brand, asset, logo, "logo")}${label}`;
}

export const MASTHEAD_CSS = `#edition { display: flex; align-items: center; color: ${shade("paper")};
        font-weight: 700; line-height: 1; white-space: nowrap; clip-path: polygon(0 0, calc(100% - 0.7em) 0, 100% 50%, calc(100% - 0.7em) 100%, 0 100%); }`;

/** The white galleries across the piece, `top` units from its top edge and cut by the bottom one. */
export function whiteGalleries(brand: BrandStage, { canvas }: Canvas, top: number): string {
  const asset = need(brand.library.illustrations, "gallery1", brand.library);
  const count = Math.max(1, Math.round(canvas.width / 1200));
  const width = canvas.width / count - 40;
  return Array.from({ length: count }, (_, index) =>
    img(
      brand,
      asset,
      {
        left: 20 + index * (width + 40),
        top,
        width,
        height: (width * asset.height) / asset.width,
      },
      `gallery-${index}`,
    ),
  ).join("");
}

export const galleriesHeight = ({ canvas }: Canvas): number => {
  const count = Math.max(1, Math.round(canvas.width / 1200));
  return ((canvas.width / count - 40) * 441.4) / 989.53;
};

/**
 * Where each block starts, one under the other: the free height goes between them, up to
 * `widest` each, and what is left over and under them all.
 */
export function stacked(
  heights: readonly number[],
  { top, height }: Pick<Box, "top" | "height">,
  widest: number,
): number[] {
  const gaps = Math.max(1, heights.length - 1);
  const free = height - heights.reduce((sum, each) => sum + each, 0);
  const gap = Math.min(widest, free / gaps);
  let next = top + Math.max(0, free - gap * gaps) / 2;
  return heights.map((each) => {
    const start = next;
    next += each + gap;
    return start;
  });
}

export const OPEN_WORDS_CSS = `#headline { font-family: Arvo, serif; font-weight: 700; text-wrap: balance; }
      #lead { font-weight: 600; text-wrap: balance; }`;
