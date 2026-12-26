import {
  ADDRESS_CSS,
  addressCard,
  at,
  type Box,
  BUBBLE_CSS,
  bubble,
  EDITION_CSS,
  header,
  img,
  need,
  POSTER,
  px,
  qrCard,
} from "../blocks/poster.js";
import { qrTarget } from "../blocks/qr.js";
import type { BrandAsset, BrandLibrary } from "../brand/library.js";
import {
  ARCH,
  ARCH_PAD,
  DEFAULT_ILLUSTRATION,
  DEFAULT_SPEAKER,
  GALLERY,
  type Grid,
  type InformationLayout,
  type Item,
  informationLayout,
  itemsOf,
  LEAD_LINE,
  MAX_ITEMS,
  type Pane,
  TEXT,
} from "./information-layout.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

/** Two seconds more than the other pieces: up to six points have to be read. */
const DURATION = 10;
const STILL_AT = 5;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.9, 0.4)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/** The drawings a request can ask for over the cornice. */
const ILLUSTRATIONS: Readonly<Record<string, (library: BrandLibrary) => BrandAsset>> = {
  lighthouse: (library) => need(library.illustrations, "lighthouse", library),
  compass: (library) => need(library.illustrations, "compassRose", library),
  crab: (library) => need(library.characters, "crab", library),
  shrimp: (library) => need(library.characters, "shrimp", library),
  seagull: (library) => need(library.illustrations, "seagullWingsUp", library),
};

/** Who can say the headline. */
const SPEAKERS: Readonly<Record<string, string>> = {
  emilia: "emiliaWave",
  crab: "crab",
  shrimp: "shrimp",
  octopus: "octopus",
  scallop: "scallop",
};

const numbers = Array.from({ length: MAX_ITEMS }, (_, index) => index + 1);
const everyItem = (suffix: string, value: number) =>
  Object.fromEntries(numbers.map((number) => [`item${number}${suffix}`, value]));

/**
 * #1420: an informative post with 2 to 6 numbered points (mentors, prizes, how to get
 * there, where people come from). Each point is a window of one of A Coruña's galleries,
 * drawn with the edition's own art; one of the cast tells it and the chosen drawing stands on the
 * cornice, beside a photo when there is one.
 */
export const informationTemplate: CampaignTemplate = {
  id: "information",
  version: 1,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  requiredFields: ["headline", "item1", "item2"],
  optionalFields: [
    "lead",
    ...numbers.slice(2).map((number) => `item${number}`),
    ...numbers.map((number) => `item${number}Detail`),
    ...numbers.map((number) => `item${number}Figure`),
    "illustration",
    "speaker",
    "edition",
    "infoLabel",
    "cta",
    "qr",
  ],
  optionalImages: ["photo"],
  fieldMaxLength: {
    headline: 40,
    lead: 100,
    ...everyItem("", 28),
    ...everyItem("Detail", 50),
    ...everyItem("Figure", 7),
    edition: 14,
    infoLabel: 24,
    cta: 24,
    qr: 80,
  },
  fieldValues: { illustration: Object.keys(ILLUSTRATIONS), speaker: Object.keys(SPEAKERS) },
  compose: composeInformation,
};

/** A horizontal cut of the gallery drawing, from its height `from`, across the facade. */
function galleryCut(input: TemplateInput, box: Box, from: number, id: string): string {
  const { brand } = input;
  const asset = need(brand.library.illustrations, "gallery1", brand.library);
  const height = box.width / GALLERY.ratio;
  return `<div id="${id}" class="cut" style="${at(box)}">${img(brand, asset, { left: 0, top: -from * height, width: box.width, height }, `${id}-art`)}</div>`;
}

const size = (value: number) => `font-size:${value.toFixed(1)}px`;

function point(item: Item, index: number, pane: Pane, grid: Grid): string {
  const { figure } = grid;
  const big = item.figure
    ? `<b class="figure" style="${size(figure.size)}">${escapeHtml(item.figure)}</b>`
    : "";
  const heading = item.heading
    ? `<h2 style="${size(grid.size * TEXT.heading)}">${escapeHtml(item.heading)}</h2>`
    : "";
  const detail = item.detail ? `<p style="${size(grid.size)}">${escapeHtml(item.detail)}</p>` : "";
  return `<div class="pane" style="${at(pane)}"><div class="point" style="animation-delay:${900 + index * 220}ms, 8.8s">
          <i style="${size(grid.size * 1.1)}">${index + 1}</i>
          <div class="words" style="width:${Math.ceil(pane.textWidth)}px">${figure.above ? big : ""}${heading}${detail}</div>${figure.above ? "" : big}
        </div></div>`;
}

function facade(input: TemplateInput, { facade: f }: InformationLayout): string {
  const wall = {
    left: f.box.left + 14,
    top: f.top.top + f.top.height - 2,
    width: f.box.width - 28,
    height: (f.base.height ? f.base.top : f.box.top + f.box.height) - f.top.top - f.top.height + 4,
  };
  const items = itemsOf(input.fields);
  return `<div id="wall" style="${at(wall)}"></div>
      ${galleryCut(input, f.top, 0, "cornice")}
      ${f.base.height ? galleryCut(input, f.base, GALLERY.base.from, "base") : ""}
      ${f.grid.panes.map((pane, index) => point(items[index] as Item, index, pane, f.grid)).join("\n      ")}`;
}

function scene(input: TemplateInput, { scene: s }: InformationLayout): string {
  const { brand, fields, images } = input;
  const { library } = brand;
  const name = fields.illustration ?? DEFAULT_ILLUSTRATION;
  const speaker = fields.speaker ?? DEFAULT_SPEAKER;
  const drawing = (ILLUSTRATIONS[name] as (library: BrandLibrary) => BrandAsset)(library);
  const whole = ({ width, height }: Box): Box => ({ left: 0, top: 0, width, height });
  const actor = (id: string, box: Box | null, asset: BrandAsset, kind = "") =>
    box
      ? `<div id="${id}" class="hop ${kind}" style="${at(box)}">${img(brand, asset, whole(box), `${id}-art`)}</div>`
      : "";
  const photo =
    images.photo && s.photo
      ? `<div id="photo" class="hop" style="${at(s.photo)}"><img src="${brand.use(images.photo).src}" alt="" /></div>`
      : "";
  return `${photo}
      ${actor("gull", s.gull, need(library.illustrations, "seagullWingsUp", library))}
      ${actor("illustration", s.illustration, drawing, name)}
      ${actor("speaker", s.speaker, need(library.characters, SPEAKERS[speaker] as string, library), `by-${speaker}`)}`;
}

function styles(input: TemplateInput, layout: InformationLayout): string {
  const { width, height } = input.format;
  const { grid } = layout.facade;
  const c = POSTER;
  return `
      ${input.brand.fontFaces()}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${c.sky}; }
      #sky { position: absolute; inset: 0; background: linear-gradient(180deg, ${c.skyTop} 0%, ${c.sky} 100%); }
      #stage { position: absolute; left: 0; top: 0; width: ${px(layout.canvas.width)}; height: ${px(layout.canvas.height)};
        transform: scale(${layout.scale}); transform-origin: 0 0; color: ${c.ink}; font-family: Inter, sans-serif; }
      #stage > * { position: absolute; }
      .art { display: block; position: absolute; }
      #frame { border: 3px solid ${c.ink}; border-radius: 44px; }
      .card { background: ${c.cream}; border: 3px solid ${c.ink}; border-radius: 40px; }
      #lockup { background: ${c.ink}; border-radius: 26px; }
      #qr-code svg { display: block; width: 100%; height: 100%; }
      ${EDITION_CSS}
      ${BUBBLE_CSS}
      ${ADDRESS_CSS}
      .cut { overflow: hidden; }
      #wall { background: #ffffff; }
      .pane { background: ${c.sky}; border-radius: 50% 50% 14px 14px / ${ARCH}px ${ARCH}px 14px 14px; overflow: hidden; }
      .point { position: absolute; inset: 0; padding: ${ARCH_PAD}px ${grid.pad.toFixed(1)}px 0; display: flex; align-items: center;
        gap: ${grid.gap.toFixed(1)}px; background: ${c.skyTop}; }
      .point i { flex: none; width: ${grid.disc.toFixed(1)}px; height: ${grid.disc.toFixed(1)}px; border-radius: 50%; background: ${c.ink};
        color: ${c.cream}; font-family: Arvo, serif; font-style: normal; font-weight: 700; display: flex; align-items: center; justify-content: center; }
      .words { flex: none; }
      .point h2 { font-family: Arvo, serif; font-weight: 700; line-height: ${TEXT.headingLine}; }
      .point p { font-weight: 400; line-height: ${TEXT.detailLine}; }
      .point h2 + p { margin-top: ${(grid.size * TEXT.between).toFixed(1)}px; }
      .figure { display: block; font-family: Inter, sans-serif; font-weight: 700; line-height: 1.05; color: ${c.red}; white-space: nowrap; }
      .point > .figure { flex: none; margin-left: auto; }
      #photo { background: ${c.cream}; border: 3px solid ${c.ink}; border-radius: 22px; padding: 12px; rotate: -1.5deg; }
      #photo img { display: block; width: 100%; height: 100%; object-fit: contain; border-radius: 10px; }
      .compass img { object-fit: cover; object-position: 0 50%; border-radius: 50%; }
      #lead { font-family: Inter, sans-serif; font-weight: 400; line-height: ${LEAD_LINE}; }
      /* Motion: the gallery is there from the first frame with its windows unlit. The cast
         arrives and the windows light up one by one; at the end all of it goes back. */
      .point { animation: light 600ms ${EASE_OUT} both, leave 500ms linear 8.8s forwards; }
      .point i { animation: disc 500ms ${POP} both; animation-delay: inherit; }
      .pop { animation: pop 600ms ${POP} 200ms both, leave 400ms linear 9s forwards; transform-origin: 80% 100%; }
      #tail { animation: fade 300ms linear 600ms both, leave 400ms linear 9s forwards; }
      .in { animation: rise 700ms ${EASE_OUT} 700ms both, leave 400ms linear 9s forwards; }
      .rise { animation: rise 700ms ${EASE_OUT} 900ms both, leave 400ms linear 9s forwards; }
      .slide { animation: slide 700ms ${EASE_OUT} 1s both, leave 400ms linear 9s forwards; }
      .hop { animation: up 700ms ${POP} 500ms both, down 400ms ${EASE_IN} 9s forwards; }
      #speaker { animation-delay: 300ms, 9s; }
      #speaker img { transform-origin: 50% 100%; animation: sway 2s ease-in-out 2s 3; }
      #speaker.by-emilia img { transform-origin: 34% 100%; }
      #gull img, .crab img, .shrimp img, .seagull img { transform-origin: 50% 100%; animation: sway 2.4s ease-in-out 2.4s 2; }
      .compass img { animation: needle 3s ${EASE_OUT} 700ms both; }
      @keyframes light { from { opacity: 0; } to { opacity: 1; } }
      @keyframes disc { from { transform: scale(0); } to { transform: none; } }
      @keyframes needle { from { transform: rotate(-200deg); } to { transform: none; } }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes slide { from { opacity: 0; transform: translateX(-40px); } to { opacity: 1; transform: none; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
      @keyframes up { from { opacity: 0; transform: translateY(45%); } to { opacity: 1; transform: none; } }
      @keyframes down { to { opacity: 0; transform: translateY(45%); } }
      @keyframes sway { 25% { transform: rotate(-3deg); } 75% { transform: rotate(3deg); } }
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes leave { to { opacity: 0; } }`;
}

function composeInformation(input: TemplateInput): string {
  const { format, locale, fields, images } = input;
  const { width, height } = format;
  const layout = informationLayout(format, fields, images.photo ?? null);
  const target = qrTarget(fields);
  const lead = fields.lead
    ? `<p id="lead" class="in" style="${at(layout.lead)};${size(layout.lead.size)}">${escapeHtml(fields.lead)}</p>`
    : "";
  const stage = `<div id="stage">
      <div id="frame" style="${at(layout.frame)}"></div>
      ${scene(input, layout)}
      ${facade(input, layout)}
      ${header(input.brand, fields.edition, layout)}
      ${bubble(fields.headline ?? "", layout.headline.size, layout.bubble, layout.tailInset)}
      ${lead}
      ${target ? qrCard(target, layout.qr) : ""}
      ${addressCard(fields, layout.pill, { labelSize: layout.labelSize })}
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
      <div id="sky" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="0"></div>
      <div id="piece" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="1">${stage}</div>
    </div>
  </body>
</html>
`;
}
