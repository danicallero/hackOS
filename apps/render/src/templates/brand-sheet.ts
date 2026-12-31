import { BRAND_LOGO_COLORS, type BrandLogoColor } from "@hackos/shared/brand";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { POSTER } from "../blocks/poster.js";
import type { BrandAsset } from "../brand/library.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 2;

/**
 * #1420: every file of the brand library on one page, at its own proportions, to review
 * the library before templates use it; a sequence shows its first drawing. Static, so it
 * renders as a still.
 */
export const brandSheetTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES["brand-sheet"],
  durationSeconds: DURATION,
  stillAtSeconds: 1,
  compose: composeBrandSheet,
};

const LOGO_GROUND: Record<BrandLogoColor, string> = {
  navy: POSTER.cream,
  cream: POSTER.ink,
  blue: POSTER.ink,
  red: POSTER.cream,
  black: POSTER.cream,
};

/** Portrait formats wrap the rows into more lines and a link preview is short: a smaller unit. */
function sheetUnit(ratio: number, side: number): number {
  if (ratio < 1) return Math.round(side / 75);
  return Math.round(side / (ratio > 1.85 ? 70 : 60));
}

function composeBrandSheet({ format, locale, brand }: TemplateInput): string {
  const { width, height, safe } = format;
  const { logos, characters, illustrations, sequences } = brand.library;
  const unit = sheetUnit(width / height, Math.min(width, height));
  const image = (asset: BrandAsset, boxHeight: number) => {
    const placed = brand.use(asset);
    const boxWidth = Math.round((boxHeight * placed.width) / placed.height);
    return `<img src="${placed.src}" width="${boxWidth}" height="${boxHeight}" alt="" />`;
  };
  const swatches = Object.entries(brand.colors)
    .map(
      ([name, hex]) =>
        `<div class="swatch"><span style="background:${hex}"></span>${escapeHtml(name)} ${hex}</div>`,
    )
    .join("");
  const logoRows = (["horizontal", "compact", "vertical"] as const)
    .map(
      (layout) =>
        `<div class="row">${BRAND_LOGO_COLORS.map(
          (color) =>
            `<div class="tile" style="background:${LOGO_GROUND[color]}">${image(logos[`${layout}-${color}`]!, layout === "horizontal" ? unit * 2 : unit * 5)}</div>`,
        ).join("")}</div>`,
    )
    .join("");
  const firstDrawings = Object.values(sequences).flatMap((drawings) => drawings.slice(0, 1));
  const figures = (assets: readonly BrandAsset[], ground: string) =>
    `<div class="row tile" style="background:${ground}">${assets
      .map((asset) => image(asset, unit * 7))
      .join("")}</div>`;

  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <style>
      ${brand.fontFaces()}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${POSTER.cream}; }
      #sheet {
        position: absolute;
        inset: ${safe.top}px ${safe.right}px ${safe.bottom}px ${safe.left}px;
        display: flex;
        flex-direction: column;
        gap: ${unit}px;
        color: ${POSTER.ink};
        font: 400 ${unit}px/1.3 Inter, sans-serif;
      }
      h1 { font: 700 ${unit * 3}px/1.1 Arvo, Inter, serif; }
      .row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: ${unit}px; }
      .swatch { display: flex; align-items: center; gap: ${Math.round(unit / 2)}px; }
      .swatch span { width: ${unit * 2}px; height: ${unit * 2}px; outline: 1px solid ${POSTER.ink}; }
      .tile { padding: ${Math.round(unit / 2)}px; }
      img { display: block; }
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="${DURATION}" data-width="${width}" data-height="${height}">
      <div id="sheet" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="0">
        <h1>${escapeHtml(brand.library.id)}</h1>
        <p>${brand.fontName("display", 700)} 700 · ${brand.fontName("text", 400)} 400 / <b>700</b></p>
        <div class="row">${swatches}</div>
        <div class="row"><div class="tile" style="background:${POSTER.ink}">${image(brand.library.mark, unit * 4)}</div></div>
        ${logoRows}
        ${figures([...Object.values(characters), ...firstDrawings], POSTER.cream)}
        <!-- The line art and the cloud are white: they are drawn for dark grounds. -->
        ${figures(Object.values(illustrations), POSTER.ink)}
      </div>
    </div>
  </body>
</html>
`;
}
