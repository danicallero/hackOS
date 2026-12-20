import type { CampaignFormat } from "@hackos/shared/campaign-render";
import type { BrandAsset, BrandStage } from "../brand/library.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
/** Every entrance has settled by then and the exit has not started. */
const STILL_AT = 4;
const EXIT_AT = 7.2;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";

/**
 * #1420: the announcement and registration piece. Text stays on the left or on top and
 * the scene (the Coruña galleries, Emilia and the gulls) takes the rest, so every format
 * gets its own hierarchy instead of a crop of one image. Text and Emilia leave before the
 * end and the scenery only moves in whole cycles, so screens can loop it without a jump.
 */
export const announcementTemplate: CampaignTemplate = {
  id: "announcement",
  version: 1,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  requiredFields: ["headline", "dates"],
  optionalFields: ["kicker", "place", "cta"],
  fieldMaxLength: { headline: 90, kicker: 40, dates: 40, place: 60, cta: 40 },
  compose: composeAnnouncement,
};

/**
 * Sizes are in `unit`, a hundredth of the short side. `side` puts the text in a column
 * with Emilia beside it; `stack` puts the text over the scene.
 */
interface Layout {
  unit: number;
  /** Text grows in tall formats, which have far more room below the logo. */
  text: number;
  arrangement: "side" | "stack";
  /** Share of the width the text column may use, from the left edge. */
  textWidth: number;
  headline: number;
  galleryHeight: number;
  emiliaHeight: number;
}

export function announcementLayout({ width, height }: CampaignFormat): Layout {
  const unit = Math.min(width, height) / 100;
  const ratio = width / height;
  if (ratio > 1.2) {
    return {
      unit,
      text: 1,
      arrangement: "side",
      textWidth: 0.56,
      headline: 8.5,
      galleryHeight: 0.2 * height,
      emiliaHeight: 0.56 * height,
    };
  }
  if (ratio > 0.9) {
    return {
      unit,
      text: 1,
      arrangement: "side",
      textWidth: 0.6,
      headline: 7.2,
      galleryHeight: 0.14 * height,
      emiliaHeight: 0.34 * height,
    };
  }
  return {
    unit,
    text: ratio < 0.65 ? 1.25 : 1,
    arrangement: "stack",
    textWidth: 1,
    headline: 10.5,
    galleryHeight: 0.12 * height,
    emiliaHeight: 0.21 * height,
  };
}

/** Long headlines shrink, down to 60 %, so they keep about the same number of lines. */
export function headlineScale(headline: string): number {
  return Math.min(1, Math.max(0.6, Math.sqrt(28 / Math.max(1, headline.length))));
}

const px = (value: number) => `${Math.round(value)}px`;

function img(brand: BrandStage, asset: BrandAsset, boxHeight: number, extra = "") {
  const placed = brand.use(asset);
  const boxWidth = (boxHeight * placed.width) / placed.height;
  return `<img src="${placed.src}" width="${Math.round(boxWidth)}" height="${Math.round(boxHeight)}" alt=""${extra} />`;
}

/** The galleries of the Marina, side by side across the whole width, as the ground. */
function galleries(brand: BrandStage, frameWidth: number, height: number): string {
  const { gallery1, gallery3 } = brand.library.illustrations;
  const facades = [gallery1, gallery3].filter((asset): asset is BrandAsset => Boolean(asset));
  const tiles: string[] = [];
  let covered = 0;
  for (let i = 0; covered < frameWidth; i++) {
    const asset = facades[i % facades.length]!;
    covered += (height * asset.width) / asset.height;
    tiles.push(img(brand, asset, height));
  }
  return tiles.join("");
}

function textBlock(fields: Record<string, string>): string {
  const kicker = fields.kicker ? `<p id="kicker" class="in">${escapeHtml(fields.kicker)}</p>` : "";
  const place = fields.place ? `<span>${escapeHtml(fields.place)}</span>` : "";
  const cta = fields.cta ? `<p id="cta" class="in"><span>${escapeHtml(fields.cta)}</span></p>` : "";
  return `${kicker}
          <h1 id="headline" class="in">${escapeHtml(fields.headline ?? "")}</h1>
          <p id="details" class="in"><span>${escapeHtml(fields.dates ?? "")}</span>${place}</p>
          ${cta}`;
}

function styles(input: TemplateInput, layout: Layout): string {
  const { format, brand, fields } = input;
  const { width, height, safe } = format;
  const { unit } = layout;
  const t = unit * layout.text;
  const p = brand.library.palette;
  const textRight = width - layout.textWidth * width;
  const textBottom =
    layout.arrangement === "side"
      ? layout.galleryHeight + unit * 4
      : layout.galleryHeight + layout.emiliaHeight + unit * 3;
  const headline = t * layout.headline * headlineScale(fields.headline ?? "");
  return `
      ${brand.fontFaces()}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${p.navy}; }
      img { display: block; }
      #scene, #cast, #content { position: absolute; inset: 0; }
      #ground { position: absolute; left: 0; bottom: 0; display: flex; align-items: flex-end; }
      #cloud { position: absolute; top: ${px(safe.top * 0.6)}; right: ${px(-unit * 6)}; opacity: 0.92;
        animation: drift 4s ease-in-out 2 alternate both; }
      #gull { position: absolute; top: ${px(safe.top + unit * 14)}; right: ${px(safe.right + unit * 4)};
        animation: bob 1s ease-in-out 8 alternate both; }
      #gull img + img { position: absolute; inset: 0; animation: flap 500ms linear 16 both; }
      #emilia { position: absolute; right: ${px(safe.right + unit * 2)}; bottom: ${px(layout.galleryHeight - unit)};
        animation: out 600ms ease-in ${EXIT_AT}s forwards; }
      #emilia img { transform-origin: 50% 100%;
        animation: hop 900ms ${EASE_OUT} 400ms both, sway 2.8s ease-in-out 1.6s 2; }
      #text {
        position: absolute;
        top: ${px(safe.top)}; left: ${px(safe.left)};
        right: ${px(Math.max(safe.right, textRight))};
        bottom: ${px(Math.max(safe.bottom, textBottom))};
        display: flex; flex-direction: column; align-items: flex-start;
        gap: ${px(t * 2.6)};
        color: ${p.cream};
        font-family: Inter, sans-serif;
        animation: out 600ms ease-in ${EXIT_AT}s forwards;
      }
      #logo { margin-bottom: auto; animation: fall 700ms ${EASE_OUT} both; }
      #kicker { font-weight: 700; font-size: ${px(t * 3.1)}; letter-spacing: 0.08em; text-transform: uppercase; color: ${p.yellow}; }
      #headline { font-family: Arvo, serif; font-weight: 700; font-size: ${px(headline)}; line-height: 1.06; overflow-wrap: anywhere; }
      #details { display: flex; flex-direction: column; font-size: ${px(t * 3.5)}; line-height: 1.25; color: ${p.sky}; }
      #details span:first-child { font-weight: 700; }
      #cta span { display: inline-block; padding: ${px(t * 1.4)} ${px(t * 3)}; border-radius: 999px;
        background: ${p.yellow}; color: ${p.navy}; font-weight: 700; font-size: ${px(t * 3.1)}; }
      .in { animation: rise 800ms ${EASE_OUT} both; }
      #kicker { animation-delay: 250ms; }
      #headline { animation-delay: 450ms; }
      #details { animation-delay: 750ms; }
      #cta { animation-delay: 1000ms; }
      @keyframes rise { from { opacity: 0; transform: translateY(${px(unit * 4)}); } to { opacity: 1; transform: none; } }
      @keyframes fall { from { opacity: 0; transform: translateY(${px(-unit * 3)}); } to { opacity: 1; transform: none; } }
      @keyframes hop { from { opacity: 0; transform: translateY(40%) scale(0.9); } to { opacity: 1; transform: none; } }
      @keyframes sway { 25% { transform: rotate(-2deg); } 75% { transform: rotate(2deg); } }
      @keyframes out { to { opacity: 0; } }
      @keyframes drift { from { transform: translateX(0); } to { transform: translateX(${px(-unit * 8)}); } }
      @keyframes bob { from { transform: translateY(0); } to { transform: translateY(${px(unit * 1.5)}); } }
      @keyframes flap { 0%, 50% { opacity: 0; } 50.01%, 100% { opacity: 1; } }`;
}

function composeAnnouncement(input: TemplateInput): string {
  const { format, locale, brand, fields } = input;
  const { width, height } = format;
  const layout = announcementLayout(format);
  const { unit } = layout;
  const { logos, characters, illustrations } = brand.library;
  const clip = (id: string, track: number, body: string) =>
    `<div id="${id}" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="${track}">${body}</div>`;
  const scene = `<div id="cloud">${img(brand, illustrations.cloud!, unit * 16)}</div>
        <div id="gull">${img(brand, illustrations.seagullWingsUp!, unit * 9)}${img(brand, illustrations.seagullWingsDown!, unit * 9)}</div>
        <div id="ground">${galleries(brand, width, layout.galleryHeight)}</div>`;
  const cast = `<div id="emilia">${img(brand, characters.emiliaWave!, layout.emiliaHeight)}</div>`;
  const content = `<div id="text">
          <div id="logo">${img(brand, logos["horizontal-cream"]!, unit * layout.text * 6)}</div>
          ${textBlock(fields)}
        </div>`;

  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <style>${styles(input, layout)}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="${DURATION}" data-width="${width}" data-height="${height}">
      ${clip("scene", 0, scene)}
      ${clip("cast", 1, cast)}
      ${clip("content", 2, content)}
    </div>
  </body>
</html>
`;
}
