import type { CampaignFormat } from "@hackos/shared/campaign-render";
import type { BrandAsset, BrandLibrary, BrandStage } from "../brand/library.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
/** Every entrance has settled by then and the exit has not started. */
const STILL_AT = 4;
const EXIT_AT = 7.2;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/**
 * #1420: the registration announcement (waitlist, registration open, last places,
 * acceptances), drawn like the 2027 registration poster: the lockup with its edition tag,
 * the headline in a speech bubble, the key facts with icons, the web address and a ribbon,
 * with Emilia on the red streetlight and the mascots of past editions around her. Every
 * word comes from the request. Text and cast leave before the end and the ribbon and the
 * gulls move in whole cycles, so screens can loop the MP4.
 */
export const announcementTemplate: CampaignTemplate = {
  id: "announcement",
  version: 1,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  requiredFields: ["headline"],
  optionalFields: ["edition", "lead", "place", "dates", "people", "duration", "cta", "ribbon"],
  fieldMaxLength: {
    headline: 60,
    edition: 24,
    lead: 140,
    place: 48,
    dates: 40,
    people: 32,
    duration: 32,
    cta: 40,
    ribbon: 80,
  },
  compose: composeAnnouncement,
};

type CastName = "emilia" | "crabLaptop" | "shrimp" | "scallop" | "octopus" | "streetlight";

/**
 * One drawing in the scene. Positions are shares of the frame (`x` of the width from the
 * left, `y` of the height from the bottom, to the drawing's center and its base); `size`
 * is the drawing's height in units. `behind` puts it under the ribbon.
 */
interface Placement {
  name: CastName;
  x: number;
  y: number;
  size: number;
  behind?: boolean;
}

/**
 * Sizes are in `unit`, a hundredth of the short side. `side` puts the text in a column
 * with the scene beside it; `stack` puts the text over the scene.
 */
export interface Layout {
  unit: number;
  /** Text grows in tall formats, which have far more room below the logo. */
  text: number;
  arrangement: "side" | "stack";
  /** Share of the width the text column may use, from the left edge. */
  textWidth: number;
  /** Share of the height, from the bottom, the text must stay above. */
  textFloor: number;
  /** Where the ribbon crosses, as a share of the height from the bottom. */
  ribbonAt: number;
  headline: number;
  cast: readonly Placement[];
}

const LANDSCAPE_CAST: readonly Placement[] = [
  { name: "streetlight", x: 0.8, y: -0.18, size: 92 },
  { name: "octopus", x: 0.47, y: -0.06, size: 26, behind: true },
  { name: "crabLaptop", x: 0.62, y: 0.02, size: 27 },
  { name: "scallop", x: 0.95, y: 0.02, size: 16 },
];

const SQUARE_CAST: readonly Placement[] = [
  { name: "streetlight", x: 0.86, y: -0.12, size: 52 },
  { name: "octopus", x: 0.12, y: -0.07, size: 22, behind: true },
  { name: "crabLaptop", x: 0.55, y: 0.02, size: 22 },
  { name: "scallop", x: 0.33, y: 0.02, size: 12 },
];

const PORTRAIT_CAST: readonly Placement[] = [
  { name: "streetlight", x: 0.74, y: -0.06, size: 70 },
  { name: "octopus", x: 0.15, y: -0.03, size: 26, behind: true },
  { name: "crabLaptop", x: 0.42, y: 0.03, size: 24 },
  { name: "scallop", x: 0.94, y: 0.03, size: 13 },
];

export function announcementLayout({ width, height }: CampaignFormat): Layout {
  const unit = Math.min(width, height) / 100;
  const ratio = width / height;
  if (ratio > 1.2) {
    return {
      unit,
      text: 1,
      arrangement: "side",
      textWidth: 0.58,
      textFloor: 0.24,
      ribbonAt: 0.15,
      headline: 7,
      cast: LANDSCAPE_CAST,
    };
  }
  if (ratio > 0.9) {
    return {
      unit,
      text: 1,
      arrangement: "side",
      textWidth: 0.62,
      textFloor: 0.27,
      ribbonAt: 0.17,
      headline: 6.2,
      cast: SQUARE_CAST,
    };
  }
  const tall = ratio < 0.65;
  return {
    unit,
    text: tall ? 1.35 : 1,
    arrangement: "stack",
    textWidth: 1,
    textFloor: tall ? 0.42 : 0.4,
    ribbonAt: tall ? 0.31 : 0.3,
    headline: 8,
    cast: PORTRAIT_CAST,
  };
}

/** Long headlines shrink, down to 60 %, so they keep about the same number of lines. */
export function headlineScale(headline: string): number {
  return Math.min(1, Math.max(0.6, Math.sqrt(24 / Math.max(1, headline.length))));
}

/** About how wide a character is, as a share of the font size, to estimate line counts. */
const CAPITAL_WIDTH = 0.76;
const ARVO_WIDTH = 0.6;
const INTER_WIDTH = 0.54;
/** Width over height of the horizontal lockup. */
const LOCKUP_RATIO = 2004.75 / 306.68;
/** Text never shrinks below this share of its size to fit. */
const MIN_FIT = 0.55;

/** The headline's font size: its scale, capped so the longest word fits on one line. */
export function headlineSize(headline: string, base: number, lineWidth: number): number {
  const longest = Math.max(1, ...headline.split(/\s+/).map((word) => word.length));
  return Math.min(base * headlineScale(headline), lineWidth / (longest * CAPITAL_WIDTH));
}

const px = (value: number) => `${Math.round(value)}px`;

/** The area the text may use, in px. */
export function textBox(format: CampaignFormat, layout: Layout) {
  const { width, height, safe } = format;
  const right = Math.max(safe.right, width - layout.textWidth * width);
  const bottom = Math.max(safe.bottom, height * layout.textFloor);
  return { width: width - safe.left - right, height: height - safe.top - bottom };
}

const lineCount = (chars: number, size: number, charWidth: number, width: number) =>
  Math.max(1, Math.ceil((chars * size * charWidth) / width));

/** Rows the facts take when they wrap in `width`, and how tall they are, at text size `t`. */
function factsHeight(fields: Record<string, string>, t: number, width: number): number {
  const items = FACTS.map((name) => fields[name])
    .filter((value): value is string => Boolean(value))
    .map((value) => {
      const span = t * 4.6 + value.length * ARVO_WIDTH * t * 3;
      return { span: Math.min(span, width), lines: lineCount(1, span, 1, width) };
    });
  let height = 0;
  let row = { used: Number.POSITIVE_INFINITY, lines: 0 };
  for (const item of items) {
    if (row.used + t * 4 + item.span > width) {
      height += row.lines * t * 3.6 + (row.lines > 0 ? t * 1.4 : 0);
      row = { used: item.span, lines: item.lines };
    } else {
      row = { used: row.used + t * 4 + item.span, lines: Math.max(row.lines, item.lines) };
    }
  }
  return height + row.lines * t * 3.6;
}

/** How tall the text block is at text size `t`, by the widths above. */
export function textHeight(
  fields: Record<string, string>,
  t: number,
  layout: Layout,
  width: number,
) {
  const headline = fields.headline ?? "";
  const bubbleWidth = width - t * 8.4;
  const size = headlineSize(headline, t * layout.headline, bubbleWidth);
  const parts = [
    t * 8.2,
    lineCount(headline.length, size, CAPITAL_WIDTH, bubbleWidth) * size * 1.08 + t * 5.2,
  ];
  if (fields.lead) parts.push(lineCount(fields.lead.length, t * 3, INTER_WIDTH, width) * t * 4.05);
  const facts = factsHeight(fields, t, width);
  if (facts > 0) parts.push(facts);
  if (fields.cta) parts.push(t * 6.6);
  return parts.reduce((sum, part) => sum + part, 0) + (parts.length - 1) * t * 2.4;
}

/** How wide the lockup row and the address pill are at text size `t`. */
function widestLine(fields: Record<string, string>, t: number): number {
  const edition = fields.edition ? t * 6 + fields.edition.length * 0.72 * t * 2.4 : 0;
  const header = t * (5 * LOCKUP_RATIO + 5.2) + edition;
  const cta = fields.cta ? t * 6.8 + fields.cta.length * INTER_WIDTH * t * 3 : 0;
  return Math.max(header, cta);
}

/**
 * The share of its full size the text is set at: the largest, down to 55 %, at which the
 * block fits its area and its lockup row and address fit across.
 */
export function fitText(fields: Record<string, string>, format: CampaignFormat, layout: Layout) {
  const box = textBox(format, layout);
  for (let fit = 1; fit > MIN_FIT; fit -= 0.05) {
    const t = layout.unit * layout.text * fit;
    if (
      textHeight(fields, t, layout, box.width) <= box.height &&
      widestLine(fields, t) <= box.width
    ) {
      return fit;
    }
  }
  return MIN_FIT;
}

function img(brand: BrandStage, asset: BrandAsset, boxHeight: number, extra = "") {
  const placed = brand.use(asset);
  const boxWidth = (boxHeight * placed.width) / placed.height;
  return `<img src="${placed.src}" width="${Math.round(boxWidth)}" height="${Math.round(boxHeight)}" alt=""${extra} />`;
}

function castAsset(library: BrandLibrary, name: CastName): BrandAsset {
  const asset =
    name === "streetlight" ? library.illustrations.streetlight : library.characters[name];
  if (!asset) throw new Error(`${library.id} has no ${name}`);
  return asset;
}

/** How tall Emilia on the streetlight is, as a share of the streetlight's height. */
const EMILIA_ON_LIGHT = 0.34;
/** Where the streetlight's left arm is, as shares of its width and height. */
const ARM = { x: 0.16, y: 0.9 };

/**
 * Emilia stands on the streetlight's left arm, so she moves with it. When the text sits
 * above the scene, the streetlight shrinks until her head stays under the text.
 */
export function streetlightHeight(format: CampaignFormat, layout: Layout, placement: Placement) {
  const wanted = placement.size * layout.unit;
  if (layout.arrangement === "side") return wanted;
  const room = format.height * (layout.textFloor - placement.y) - layout.unit * 2;
  return Math.min(wanted, room / (ARM.y + EMILIA_ON_LIGHT));
}

function streetlight(brand: BrandStage, height: number): string {
  const { library } = brand;
  const light = castAsset(library, "streetlight");
  const width = (height * light.width) / light.height;
  const emilia = img(brand, castAsset(library, "emilia"), height * EMILIA_ON_LIGHT);
  return `<div class="post" style="width:${px(width)}">${img(brand, light, height)}<div class="emilia" style="left:${px(width * ARM.x)};bottom:${px(height * ARM.y)}">${emilia}</div></div>`;
}

function scene(input: TemplateInput, layout: Layout, behind: boolean): string {
  const { brand, format } = input;
  const { unit } = layout;
  return layout.cast
    .filter((placement) => Boolean(placement.behind) === behind)
    .map((placement, index) => {
      const body =
        placement.name === "streetlight"
          ? streetlight(brand, streetlightHeight(format, layout, placement))
          : img(brand, castAsset(brand.library, placement.name), placement.size * unit);
      const left = placement.x * format.width;
      const bottom = placement.y * format.height;
      const delay = 300 + index * 180;
      return `<div class="actor" style="left:${px(left)};bottom:${px(bottom)};animation-delay:${delay}ms, ${EXIT_AT}s">${body}</div>`;
    })
    .join("");
}

const ICONS: Record<string, string> = {
  place:
    '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  dates: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  people:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.2.6 3.5 2.8 3.5 6"/>',
  duration: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
};

const FACTS = ["place", "dates", "people", "duration"] as const;

function facts(fields: Record<string, string>): string {
  const items = FACTS.filter((name) => fields[name]).map(
    (name) =>
      `<li><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg><span>${escapeHtml(fields[name] ?? "")}</span></li>`,
  );
  return items.length > 0 ? `<ul id="facts" class="in">${items.join("")}</ul>` : "";
}

function ribbon(text: string | undefined): string {
  if (!text) return "";
  const run = `<span>${escapeHtml(text)}</span>`.repeat(6);
  return `<div id="ribbon"><div id="track"><div>${run}</div><div>${run}</div></div></div>`;
}

function textBlock(input: TemplateInput, t: number): string {
  const { brand, fields } = input;
  const logo = img(brand, brand.library.logos["horizontal-cream"]!, t * 5);
  const shrimp = img(brand, castAsset(brand.library, "shrimp"), t * 9);
  const edition = fields.edition ? `<span id="edition">${escapeHtml(fields.edition)}</span>` : "";
  const lead = fields.lead ? `<p id="lead" class="in">${escapeHtml(fields.lead)}</p>` : "";
  const cta = fields.cta ? `<p id="cta" class="in"><span>${escapeHtml(fields.cta)}</span></p>` : "";
  return `<div id="header"><div id="badge">${logo}</div>${edition}<div id="shrimp">${shrimp}</div></div>
          <h1 id="bubble" class="in"><span>${escapeHtml(fields.headline ?? "")}</span></h1>
          ${lead}
          ${facts(fields)}
          ${cta}`;
}

function styles(input: TemplateInput, layout: Layout, t: number): string {
  const { format, brand, fields } = input;
  const { width, height, safe } = format;
  const { unit } = layout;
  const p = brand.library.palette;
  const textRight = width - layout.textWidth * width;
  const textLeft = safe.left;
  const textRightEdge = width - Math.max(safe.right, textRight);
  const headline = headlineSize(
    fields.headline ?? "",
    t * layout.headline,
    textRightEdge - textLeft - t * 8.4,
  );
  return `
      ${brand.fontFaces()}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${p.sky}; }
      img { display: block; }
      #sky { position: absolute; inset: 0; background: linear-gradient(180deg, #edf4fb 0%, #dcedfc 45%, ${p.sky} 100%); }
      #facade { position: absolute; right: ${px(-unit * 4)}; bottom: ${px(height * layout.ribbonAt)}; opacity: 0.55; }
      #back, #front, #content { position: absolute; inset: 0; }
      .actor { position: absolute; transform: translateX(-50%);
        animation: pop 900ms ${POP} both, out 600ms ease-in forwards; }
      .post { position: relative; }
      .emilia { position: absolute; transform-origin: 50% 100%; animation: sway 2.8s ease-in-out 1.6s 2; }
      .gull { position: absolute; animation: bob 1s ease-in-out 8 alternate both; }
      .gull img + img { position: absolute; inset: 0; animation: flap 500ms linear 16 both; }
      #ribbon { position: absolute; left: ${px(-width * 0.1)}; width: ${px(width * 1.2)};
        bottom: ${px(height * layout.ribbonAt)}; transform: rotate(-3deg); overflow: hidden;
        background: ${p.cream}; border-block: ${px(unit * 0.5)} solid ${p.navy}; }
      #track { display: flex; width: max-content; animation: run ${DURATION}s linear both; }
      #track > div { display: flex; }
      #ribbon span { padding: ${px(unit * 1.2)} 0; font: 800 ${px(t * 2.6)}/1 Inter, sans-serif;
        text-transform: uppercase; letter-spacing: 0.04em; color: ${p.navy}; white-space: nowrap; }
      #ribbon span::after { content: "·"; margin: 0 ${px(unit * 1.6)}; }
      #text {
        position: absolute;
        top: ${px(safe.top)}; left: ${px(safe.left)};
        right: ${px(Math.max(safe.right, textRight))};
        bottom: ${px(Math.max(safe.bottom, height * layout.textFloor))};
        display: flex; flex-direction: column; align-items: flex-start;
        gap: ${px(t * 2.4)};
        color: ${p.navy};
        font-family: Inter, sans-serif;
        animation: out 600ms ease-in ${EXIT_AT}s forwards;
      }
      #header { position: relative; display: flex; align-items: center; animation: fall 700ms ${EASE_OUT} both; }
      #badge { background: ${p.navy}; padding: ${px(t * 1.6)} ${px(t * 2.6)}; border-radius: ${px(t * 1.4)}; }
      #edition { margin-left: ${px(t * 1.2)}; padding: ${px(t * 0.9)} ${px(t * 3)} ${px(t * 0.9)} ${px(t * 1.8)};
        background: ${p.red}; color: ${p.cream}; font-weight: 800; font-size: ${px(t * 2.4)};
        text-transform: uppercase; letter-spacing: 0.03em; white-space: nowrap;
        clip-path: polygon(0 0, calc(100% - ${px(t * 1.6)}) 0, 100% 50%, calc(100% - ${px(t * 1.6)}) 100%, 0 100%, ${px(t * 0.8)} 50%); }
      #shrimp { position: absolute; right: ${px(-t * 9)}; top: ${px(-t * 6.6)};
        animation: perch 800ms ${POP} 900ms both; }
      #bubble { position: relative; max-width: 100%; padding: ${px(t * 2.6)} ${px(t * 4.2)};
        background: ${p.cream}; border-radius: ${px(t * 7)};
        font: 700 ${px(headline)}/1.08 Arvo, serif; text-transform: uppercase; text-align: center;
        overflow-wrap: break-word; box-shadow: 0 ${px(unit * 0.6)} 0 rgba(3, 8, 70, 0.08); }
      #bubble::after { content: ""; position: absolute; right: ${px(t * 9)}; bottom: ${px(-t * 3.4)};
        border-left: ${px(t * 2.4)} solid transparent; border-right: ${px(t * 2.4)} solid transparent;
        border-top: ${px(t * 4)} solid ${p.cream}; transform: skewX(-28deg); }
      #lead { max-width: 34em; font-size: ${px(t * 3)}; line-height: 1.35; font-weight: 500; }
      #facts { list-style: none; display: flex; flex-wrap: wrap; max-width: ${px(t * 74)};
        gap: ${px(t * 1.4)} ${px(t * 4)}; font: 700 ${px(t * 3)}/1.2 Arvo, serif; }
      #facts li { display: flex; align-items: center; gap: ${px(t * 1.2)}; }
      #facts svg { width: ${px(t * 3.4)}; height: ${px(t * 3.4)}; flex: none; fill: none; stroke: ${p.navy};
        stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      #cta span { display: inline-block; white-space: nowrap; padding: ${px(t * 1.5)} ${px(t * 3.4)}; border-radius: 999px;
        background: ${p.navy}; color: ${p.cream}; font-weight: 700; font-size: ${px(t * 3)}; }
      .in { animation: rise 800ms ${EASE_OUT} both; }
      #bubble { animation: bubble 700ms ${POP} 250ms both; transform-origin: 75% 100%; }
      #lead { animation-delay: 550ms; }
      #facts { animation-delay: 700ms; }
      #cta { animation-delay: 900ms; }
      @keyframes rise { from { opacity: 0; transform: translateY(${px(unit * 4)}); } to { opacity: 1; transform: none; } }
      @keyframes fall { from { opacity: 0; transform: translateY(${px(-unit * 3)}); } to { opacity: 1; transform: none; } }
      @keyframes bubble { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
      @keyframes pop { from { opacity: 0; transform: translate(-50%, 30%); } to { opacity: 1; transform: translateX(-50%); } }
      @keyframes perch { from { opacity: 0; transform: translateY(40%); } to { opacity: 1; transform: none; } }
      @keyframes sway { 25% { transform: rotate(-3deg); } 75% { transform: rotate(3deg); } }
      @keyframes out { to { opacity: 0; } }
      @keyframes run { to { transform: translateX(-50%); } }
      @keyframes bob { from { transform: translateY(0); } to { transform: translateY(${px(unit * 1.5)}); } }
      @keyframes flap { 0%, 50% { opacity: 0; } 50.01%, 100% { opacity: 1; } }`;
}

function gulls(input: TemplateInput, layout: Layout): string {
  const { brand, format } = input;
  const { seagullWingsUp, seagullWingsDown } = brand.library.illustrations;
  const size = layout.unit * 7;
  const side = layout.arrangement === "side";
  const top = side
    ? format.safe.top + layout.unit * 2
    : format.height * (1 - layout.textFloor) + layout.unit * 2;
  const left = format.width * (side ? 0.5 : 0.3);
  return `<div class="gull" style="left:${px(left)};top:${px(top)}">${img(brand, seagullWingsUp!, size)}${img(brand, seagullWingsDown!, size)}</div>`;
}

function composeAnnouncement(input: TemplateInput): string {
  const { format, locale, brand, fields } = input;
  const { width, height } = format;
  const layout = announcementLayout(format);
  const t = layout.unit * layout.text * fitText(fields, format, layout);
  const clip = (id: string, track: number, body: string) =>
    `<div id="${id}" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="${track}">${body}</div>`;
  const facade = `<div id="facade">${img(brand, brand.library.illustrations.gallery2!, height * 0.62)}</div>`;
  const back = `<div id="sky"></div>${facade}${gulls(input, layout)}${scene(input, layout, true)}${ribbon(fields.ribbon)}`;
  const content = `<div id="text">
          ${textBlock(input, t)}
        </div>`;

  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <style>${styles(input, layout, t)}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="${DURATION}" data-width="${width}" data-height="${height}">
      ${clip("back", 0, back)}
      ${clip("front", 1, scene(input, layout, false))}
      ${clip("content", 2, content)}
    </div>
  </body>
</html>
`;
}
