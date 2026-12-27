import { at, type Box, img, need, px } from "../blocks/poster.js";
import { qrSvg } from "../blocks/qr.js";
import type { BrandAsset } from "../brand/library.js";
import {
  COUNT_LINE,
  DATES_LINE,
  DATES_SPACING,
  PILL,
  PLACE_LINE,
  PLACE_SPACING,
  type PlacesLeftLayout,
  placesLeftLayout,
  placesLeftQr,
  type Scrim,
  type TextBlock,
  WORD_LINE,
} from "./places-left-layout.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
/** A whole number of beacon turns, so the still shows the darkest drawing, as the covers do. */
const STILL_AT = 4;
const EXIT_AT = 7.2;
/** One flash a second: WCAG 2.3.1 allows three. */
const TURN = 1;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";

/**
 * #1420: how many places are left, a copy of the covers HackUDC made for the last weeks of
 * the 2027 registration (`a-auditorio`): the auditorium photo under navy, the status pill,
 * the number in the amber of the beacon between its words, the date, place and web address,
 * and Emilia with the V16 beacon lit. Without a photo it takes the ground of the sister
 * cover with no photo (`b-baliza`): navy with the beacon's light.
 *
 * The words before and after the number are two fields because their order changes with the
 * language: "Quedan 80 plazas", "80 places left".
 */
export const placesLeftTemplate: CampaignTemplate = {
  id: "places-left",
  version: 1,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  requiredFields: ["count"],
  optionalFields: ["status", "before", "after", "dates", "place", "cta", "qr"],
  optionalImages: ["photo"],
  fieldMaxLength: {
    status: 32,
    before: 20,
    after: 24,
    dates: 28,
    place: 48,
    cta: 24,
    qr: 120,
  },
  fieldRules: {
    count: { pattern: /^[1-9]\d{0,3}$/, hint: "a whole number from 1 to 9999" },
  },
  sampleFields: {
    status: "La baliza está encendida",
    before: "Quedan",
    count: "80",
    after: "plazas",
    dates: "26-28 FEB 2027",
    place: "A Coruña, 500 hackers",
    cta: "www.hackudc.com",
  },
  compose: composePlacesLeft,
};

/** Measured on the drawings of the beacon; the brand palette has no amber. */
export const BEACON = { light: "#f8a042", glow: "#d16818" } as const;

const NAVY = "3, 8, 70";

const gradient = ({ axis, stops }: Scrim) =>
  `linear-gradient(${axis === "x" ? "90deg" : "180deg"}, ${stops
    .map(({ at: point, alpha }) => `rgba(${NAVY}, ${alpha}) ${px(point)}`)
    .join(", ")})`;

const lampOf = ({ bird }: PlacesLeftLayout) => ({
  x: bird.left + bird.width * 0.6,
  y: bird.top + bird.height * 0.05,
});

function ground(input: TemplateInput, layout: PlacesLeftLayout): string {
  const { photo } = input.images;
  if (photo) {
    const { src } = input.brand.use(photo);
    const background = [...layout.scrims].reverse().map(gradient).join(", ");
    return `<img id="photo" src="${src}" alt="" />
      <div id="shade" style="background:${background}"></div>`;
  }
  const lamp = lampOf(layout);
  const beam = {
    left: lamp.x - 1700 * layout.unit,
    top: lamp.y - 210 * layout.unit,
    width: 1700 * layout.unit,
    height: 420 * layout.unit,
  };
  return `<div id="beam" style="${at(beam)}"><div></div></div>`;
}

/**
 * One turn of the beacon: each drawing fades in over the one before it, and the last one
 * fades out over the first, which is always there.
 */
function beaconKeyframes(count: number): string {
  const point = (index: number) => `${((100 * index) / count).toFixed(3)}%`;
  const frames: string[] = [];
  for (let index = 1; index < count; index += 1) {
    const shown =
      index === count - 1
        ? `${point(index)} { opacity: 1; }`
        : `${point(index)}, ${point(index + 1)} { opacity: 1; } ${point(index + 1.01)} { opacity: 0; }`;
    frames.push(
      `@keyframes turn-${index} { 0%, ${point(index - 1)} { opacity: 0; } ${shown} 100% { opacity: 0; } }`,
      `#beacon-${index} { animation: turn-${index} ${TURN}s linear ${DURATION / TURN} both; }`,
    );
  }
  return frames.join("\n      ");
}

const drawingsOf = ({ brand }: TemplateInput): readonly BrandAsset[] =>
  need(brand.library.sequences, "emiliaBeacon", brand.library);

function emilia(input: TemplateInput, layout: PlacesLeftLayout): string {
  const { width, height } = layout.emilia;
  const whole = { left: 0, top: 0, width, height };
  const drawings = drawingsOf(input).map((drawing, index) =>
    img(input.brand, drawing, whole, `beacon-${index}`),
  );
  const lamp = lampOf(layout);
  const spread = 2.2 * height;
  const light = {
    left: lamp.x - spread / 2,
    top: lamp.y - spread / 2,
    width: spread,
    height: spread,
  };
  return `<div id="light" style="${at(light)}"></div>
      <div id="emilia" style="${at(layout.emilia)}">${drawings.join("")}</div>`;
}

function text(id: string, value: string | undefined, block: TextBlock | null, before = "") {
  if (!value || !block) return "";
  return `<div id="${id}" style="${at(block)};font-size:${px(block.size)}">${before}<span>${escapeHtml(value)}</span></div>`;
}

/** The number, with its glow behind it. */
function count(value: string | undefined, block: TextBlock) {
  const glow: Box = {
    left: -0.35 * block.size,
    top: -0.35 * block.size,
    width: block.width + 0.7 * block.size,
    height: block.height + 0.7 * block.size,
  };
  return text("count", value, block, `<i id="glow" style="${at(glow)}"></i>`);
}

function qr(input: TemplateInput, layout: PlacesLeftLayout): string {
  const target = placesLeftQr(input.fields);
  if (!target || !layout.qr) return "";
  // The card is light, so its margin adds to the two modules of quiet zone.
  const code = qrSvg(target, {
    color: input.brand.library.palette.navy ?? "",
    quietZone: 2,
    shape: "rounded",
  });
  return `<div id="qr" style="${at(layout.qr)}">${code}</div>`;
}

function styles(input: TemplateInput, layout: PlacesLeftLayout): string {
  const { format, brand, images } = input;
  const { width, height } = format;
  const { cream, sky, red, navy } = brand.library.palette;
  const { unit, textUnit } = layout;
  const u = (value: number) => px(value * unit);
  const t = (value: number) => px(value * textUnit);
  const plain = `radial-gradient(ellipse 70% 40% at 72% 62%, rgba(209, 104, 24, 0.35), transparent 70%), radial-gradient(ellipse 90% 60% at 50% 0%, #0b1466, ${navy} 70%)`;
  return `
      ${brand.fontFaces(["display", "text", "heavy"])}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${navy}; }
      #ground, #scene, #texts { position: absolute; inset: 0; overflow: hidden; }
      #ground { background: ${images.photo ? navy : `${plain}, ${navy}`}; }
      #ground > *, #scene > *, #texts > * { position: absolute; }
      #photo { width: 100%; height: 100%; object-fit: cover; object-position: 50% 55%; }
      #shade { inset: 0; }
      #beam { transform: rotate(-14deg); transform-origin: 100% 50%; filter: blur(${u(28)}); }
      /* Clipped inside the blur, so the edges of the beam stay soft. */
      #beam div { height: 100%; clip-path: polygon(0 0, 100% 44%, 100% 56%, 0 100%);
        background: linear-gradient(90deg, transparent, rgba(248, 160, 66, 0.1) 40%, rgba(248, 160, 66, 0.28)); }
      #emilia { ${images.photo ? "" : "mix-blend-mode: lighten; "}-webkit-mask-image: radial-gradient(ellipse 50% 50% at 50% 50%, #000 62%, transparent 100%); }
      .art { position: absolute; display: block; }
      #light { background: radial-gradient(circle, ${BEACON.glow} 0%, transparent 65%); mix-blend-mode: screen; }
      #texts { color: ${cream}; font-family: Inter, sans-serif; white-space: nowrap; }
      /* Inter's kerning widens some pairs, and these end where they were measured. */
      #status, #cta, #dates, #place { font-kerning: none; }
      #status, #cta { display: flex; align-items: center; border-radius: 999px; padding: 0 ${t(PILL.padding)};
        font-weight: 800; line-height: 1; letter-spacing: ${PILL.letterSpacing}em; text-transform: uppercase; }
      #status { gap: ${t(PILL.dotGap)}; color: ${BEACON.light}; background: rgba(248, 160, 66, 0.14);
        box-shadow: inset 0 0 0 2px rgba(248, 160, 66, 0.55); }
      #dot { flex: none; width: ${t(PILL.dot)}; height: ${t(PILL.dot)}; border-radius: 50%; background: ${BEACON.light};
        box-shadow: 0 0 ${t(18)} ${t(6)} rgba(248, 160, 66, 0.75); }
      #cta { background: ${red}; }
      #before, #after { font-family: Arvo, serif; font-weight: 700; line-height: ${WORD_LINE}; text-transform: uppercase; }
      #count { font-family: Arvo, serif; font-weight: 700; line-height: ${COUNT_LINE}; color: ${BEACON.light};
        transform-origin: 40% 50%; text-shadow: 0 0 ${u(60)} rgba(248, 160, 66, 0.45), 0 ${u(8)} 0 rgba(0, 0, 0, 0.25); }
      #count span { position: relative; }
      #glow { position: absolute; background: radial-gradient(closest-side, rgba(248, 160, 66, 0.55), transparent); }
      #dates { font-weight: 900; letter-spacing: ${DATES_SPACING}em; line-height: ${DATES_LINE}; }
      #place { font-weight: 700; letter-spacing: ${PLACE_SPACING}em; line-height: ${PLACE_LINE}; color: ${sky}; white-space: ${layout.place?.lines === 2 ? "normal" : "nowrap"}; }
      #qr { background: ${cream}; border-radius: ${u(28)}; padding: ${u(10)}; }
      #qr svg { display: block; width: 100%; height: 100%; }
      /* Motion: the beacon turns from the first frame to the last; the words come in, the
         number lands, and all of them leave, so a screen loops on the photo and the beacon. */
      ${beaconKeyframes(drawingsOf(input).length)}
      #light, #glow { animation: flash ${TURN}s ease-in-out ${DURATION / TURN} both; }
      #dot { animation: blink ${TURN}s ease-in-out ${DURATION / TURN} both; }
      #status { animation: slide 600ms ${EASE_OUT} 100ms both; }
      #before { animation: slide 600ms ${EASE_OUT} 300ms both; }
      #count { animation: land 700ms ${EASE_OUT} 700ms both; }
      #after { animation: slide 600ms ${EASE_OUT} 1100ms both; }
      #dates { animation: rise 600ms ${EASE_OUT} 1400ms both; }
      #place { animation: rise 600ms ${EASE_OUT} 1500ms both; }
      #cta, #qr { animation: rise 600ms ${EASE_OUT} 1700ms both; }
      #texts { animation: out 600ms ease-in ${EXIT_AT}s forwards; }
      @keyframes flash { 0%, 12%, 78%, 100% { opacity: 0.1; } 38% { opacity: 0.7; } }
      @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
      @keyframes slide { from { opacity: 0; transform: translateX(${u(-60)}); } to { opacity: 1; transform: none; } }
      @keyframes rise { from { opacity: 0; transform: translateY(${u(40)}); } to { opacity: 1; transform: none; } }
      @keyframes land { 0% { opacity: 0; transform: scale(2); } 45% { opacity: 1; } 60% { transform: scale(0.94); } 100% { opacity: 1; transform: none; } }
      @keyframes out { to { opacity: 0; } }`;
}

function composePlacesLeft(input: TemplateInput): string {
  const { format, locale, fields, images } = input;
  const { width, height } = format;
  const layout = placesLeftLayout(format, fields, Boolean(images.photo));
  const clip = (id: string, track: number, content: string) =>
    `<div id="${id}" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="${track}">
      ${content}
    </div>`;
  const texts = [
    text("status", fields.status, layout.status, '<i id="dot"></i>'),
    count(fields.count, layout.count),
    text("before", fields.before, layout.before),
    text("after", fields.after, layout.after),
    text("dates", fields.dates, layout.dates),
    text("place", fields.place, layout.place),
    text("cta", fields.cta, layout.cta),
    qr(input, layout),
  ];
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
      ${clip("ground", 0, ground(input, layout))}
      ${clip("scene", 1, emilia(input, layout))}
      ${clip("texts", 2, texts.filter(Boolean).join("\n      "))}
    </div>
  </body>
</html>
`;
}
