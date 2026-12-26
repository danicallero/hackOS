import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  ADDRESS_CSS,
  addressCard,
  at,
  type Box,
  BUBBLE_CSS,
  BUBBLE_PAD,
  bubble,
  EDITION_CSS,
  editionTag,
  HEADLINE_LINE,
  header,
  headlineLines,
  headlineSize,
  headlineWidth,
  img,
  LOCKUP,
  POSTER,
  px,
  qrCard,
} from "../blocks/poster.js";
import { qrTarget } from "../blocks/qr.js";
import {
  character,
  fitBox,
  galleries,
  page,
  type Scene,
  sceneOf,
  type TextStyle,
} from "../blocks/scene.js";
import type { BrandAsset } from "../brand/library.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/**
 * #1420, H50: thanks to every sponsor at once. The logos are the piece, one card each and all
 * of the same size, so no sponsor looks bigger than another by the shape of its logo.
 */
export const sponsorsTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.sponsors,
  durationSeconds: DURATION,
  stillAtSeconds: 4,
  sampleFields: {
    headline: "¡Gracias a quienes lo hacéis posible!",
    lead: "Sin vosotros no habría HackUDC 2027.",
    edition: "5ª edición",
    infoLabel: "Más info en:",
    cta: "www.hackudc.com",
  },
  compose: composeSponsors,
};

const LEAD: TextStyle = { font: "interRegular", max: 42, lineHeight: 1.36 };
const PILL_HEIGHT = 107;
const GAP = 24;
/** Between the frame and what is inside it. */
const INSET = 36;
/** The space kept clear around a logo, as a share of its card's shorter side. */
const CLEAR = 0.14;
/** Most sponsors send a logo about this much wider than tall. */
const USUAL_LOGO = 2.4;
const EMILIA_RATIO = 700 / 821;
const OCTOPUS_RATIO = 946 / 996;
/** How much of the octopus shows over the cards. */
const PEEK = 0.54;

export interface SponsorsLayout extends Scene {
  frame: Box;
  lockup: Box;
  tag: Box & { size: number };
  bubble: Box;
  headline: { size: number; lines: number };
  lead: Box & { size: number };
  pill: Box;
  qr: Box;
  emilia: Box;
  octopus: Box;
  cards: Box[];
}

const NOWHERE: Box = { left: 0, top: 0, width: 0, height: 0 };

/** As many columns as make the logos largest; a last row that is not full goes centered. */
export function gridOf(count: number, box: Box): Box[] {
  const sizes = Array.from({ length: count }, (_, index) => {
    const columns = index + 1;
    const rows = Math.ceil(count / columns);
    const width = (box.width - GAP * (columns - 1)) / columns;
    const height = (box.height - GAP * (rows - 1)) / rows;
    return { columns, width, height, logo: Math.min(width, height * USUAL_LOGO) };
  });
  const { columns, width, height } = sizes.reduce((best, size) =>
    size.logo > best.logo ? size : best,
  );
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const inRow = Math.min(columns, count - row * columns);
    const rowWidth = inRow * width + (inRow - 1) * GAP;
    return {
      left: box.left + (box.width - rowWidth) / 2 + (index % columns) * (width + GAP),
      top: box.top + row * (height + GAP),
      width,
      height,
    };
  });
}

/** Whole and centered, with about the same surface as the others whatever its shape. */
export function placeLogo(logo: { width: number; height: number }, card: Box): Box {
  const clear = Math.min(card.width, card.height) * CLEAR;
  const room = { width: card.width - 2 * clear, height: card.height - 2 * clear };
  const ratio = logo.width / logo.height;
  const even = Math.sqrt(room.width * room.height * 0.6 * ratio);
  const width = Math.min(even, room.width, room.height * ratio);
  const height = width / ratio;
  return { left: (card.width - width) / 2, top: (card.height - height) / 2, width, height };
}

function headlineBubble(fields: Record<string, string>, box: Omit<Box, "height">) {
  const headline = fields.headline ?? "";
  const room = headlineWidth(box.width);
  const size = headlineSize(headline, room);
  const lines = headlineLines(headline, size, room);
  return {
    bubble: { ...box, height: lines * size * HEADLINE_LINE + 2 * BUBBLE_PAD },
    headline: { size, lines },
  };
}

/** Behind the last card of the first row, never between two. */
function peeking(cards: readonly Box[], width: number): Box {
  const [first = NOWHERE] = cards;
  const card = cards.findLast(({ top }) => top === first.top) ?? first;
  const height = width / OCTOPUS_RATIO;
  return {
    left: card.left + (card.width - width) / 2,
    top: card.top - height * PEEK,
    width,
    height,
  };
}

/** The words, the address, Emilia and the QR code in one row, in the order they are read. */
function wordsIn(fields: Record<string, string>, row: Box, emiliaWidth: number) {
  const bottom = row.top + row.height;
  const right = row.left + row.width;
  const qrSide = qrTarget(fields) ? Math.min(row.height, 280) : 0;
  const qr = { left: right - qrSide, top: bottom - qrSide, width: qrSide, height: qrSide };
  const emiliaHeight = Math.min(row.height, emiliaWidth / EMILIA_RATIO);
  const emilia = {
    left: qr.left - (qrSide > 0 ? GAP : 0) - emiliaHeight * EMILIA_RATIO,
    top: bottom - emiliaHeight,
    width: emiliaHeight * EMILIA_RATIO,
    height: emiliaHeight,
  };
  const width = emilia.left - GAP - row.left;
  const hasPill = Boolean(fields.cta ?? fields.infoLabel);
  const pill = hasPill
    ? {
        left: row.left,
        top: bottom - PILL_HEIGHT,
        width: Math.min(width, 520),
        height: PILL_HEIGHT,
      }
    : NOWHERE;
  const lead = {
    left: row.left,
    top: row.top,
    width,
    height: row.height - (hasPill ? PILL_HEIGHT + 20 : 0),
  };
  return { qr, emilia, pill, lead: { ...lead, size: fitBox(fields.lead ?? "", lead, LEAD) } };
}

/** The QR code in the corner and Emilia standing on the address card beside it. */
function wideFooter(fields: Record<string, string>, row: Box) {
  const bottom = row.top + row.height;
  const right = row.left + row.width;
  const qrSide = qrTarget(fields) ? Math.min(row.height, 280) : 0;
  const qr = { left: right - qrSide, top: bottom - qrSide, width: qrSide, height: qrSide };
  const width = row.width - (qrSide > 0 ? qrSide + GAP : 0);
  const hasPill = Boolean(fields.cta ?? fields.infoLabel);
  const pill = hasPill
    ? {
        left: row.left,
        top: bottom - PILL_HEIGHT,
        width: Math.min(width, 520),
        height: PILL_HEIGHT,
      }
    : NOWHERE;
  const feet = hasPill ? pill.top : bottom;
  const height = Math.min(feet - row.top, 290);
  const emilia = {
    left: row.left + (width - height * EMILIA_RATIO) / 2,
    top: feet - height,
    width: height * EMILIA_RATIO,
    height,
  };
  return { qr, pill, emilia };
}

/** The words in a column on the left and the logos beside them, as tall as the frame. */
function wideBlocks(fields: Record<string, string>, safe: Box) {
  const grid = {
    left: safe.left + safe.width * 0.43,
    top: safe.top + 200,
    width: safe.width * 0.57 - INSET,
    height: safe.height - 200 - INSET,
  };
  const said = headlineBubble(fields, {
    left: safe.left + 28,
    top: safe.top + 190,
    width: grid.left - GAP - safe.left - 28,
  });
  const left = safe.left + 48;
  const width = grid.left - 40 - left;
  const leadBox = { left, top: said.bubble.top + said.bubble.height + 66, width, height: 124 };
  const top = leadBox.top + (fields.lead ? leadBox.height + 20 : 0);
  const height = safe.top + safe.height - INSET - top;
  return {
    ...said,
    ...wideFooter(fields, { left, top, width, height }),
    lead: { ...leadBox, size: fitBox(fields.lead ?? "", leadBox, LEAD) },
    grid,
    octopusWidth: 180,
    tagEnd: safe.left + safe.width - 420,
  };
}

/** Bubble, logos and words one under the other. */
function stackBlocks(fields: Record<string, string>, safe: Box, isSquare: boolean) {
  const bottom = safe.top + safe.height;
  const said = headlineBubble(fields, {
    left: safe.left + 28,
    top: safe.top + 156,
    width: safe.width - 56,
  });
  const octopusWidth = isSquare ? 120 : 180;
  const top = said.bubble.top + said.bubble.height + 14 + (octopusWidth / OCTOPUS_RATIO) * PEEK;
  const rowHeight = isSquare ? 220 : 270;
  const grid = {
    left: safe.left + INSET,
    top,
    width: safe.width - 2 * INSET,
    height: bottom - INSET - rowHeight - GAP - top,
  };
  const row = {
    left: safe.left + 48,
    top: bottom - INSET - rowHeight,
    width: safe.width - 48 - INSET,
    height: rowHeight,
  };
  return {
    ...said,
    ...wordsIn(fields, row, isSquare ? 170 : 210),
    grid,
    octopusWidth,
    tagEnd: safe.left + safe.width,
  };
}

export function sponsorsLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
  count: number,
): SponsorsLayout {
  const scene = sceneOf(format, { side: 1200, stack: 1080 });
  const { safe, arrangement } = scene;
  const { grid, octopusWidth, tagEnd, ...blocks } =
    arrangement === "wide"
      ? wideBlocks(fields, safe)
      : stackBlocks(fields, safe, arrangement === "side");
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  const cards = gridOf(count, grid);
  return {
    ...scene,
    ...blocks,
    lockup,
    tag: editionTag(fields.edition, lockup, tagEnd),
    frame: { left: safe.left, top: safe.top + 68, width: safe.width, height: safe.height - 68 },
    cards,
    octopus: peeking(cards, octopusWidth),
  };
}

/** The logos the request brings, by their number and not by the order they came in. */
const logosOf = (images: TemplateInput["images"]): BrandAsset[] =>
  [...(sponsorsTemplate.requiredImages ?? []), ...(sponsorsTemplate.optionalImages ?? [])]
    .map((name) => images[name])
    .filter((logo) => logo !== undefined);

function styles(cards: number): string {
  const c = POSTER;
  // However many there are, the last one is in place well before the still.
  const step = 1200 / cards;
  const delays = Array.from(
    { length: cards },
    (_, index) => `#card-${index} { animation-delay: ${Math.round(700 + index * step)}ms, 6.9s; }`,
  );
  return `
      [id^="gallery-"] { opacity: 0.32; }
      #frame { border: 3px solid ${c.ink}; border-radius: 44px; }
      .card { background: ${c.cream}; border: 3px solid ${c.ink}; border-radius: 40px; }
      .logo { border: 3px solid ${c.ink}; border-radius: 28px; background: #ffffff; }
      .logo.dark { background: ${c.ink}; box-shadow: inset 0 0 0 4px ${c.cream}; }
      .logo img { object-fit: contain; }
      #qr-code svg { display: block; width: 100%; height: 100%; }
      ${EDITION_CSS}
      ${BUBBLE_CSS}
      ${ADDRESS_CSS}
      #lead { font-family: Inter, sans-serif; font-weight: 400; line-height: ${LEAD.lineHeight}; }
      /* Everything enters by 2.6 s and is gone by 7.4 s, so the last frame is the first. */
      .logo { animation: pop 600ms ${POP} both, leave 400ms linear 6.9s forwards; }
      ${delays.join("\n      ")}
      .pop { animation: pop 600ms ${POP} 300ms both, leave 400ms linear 6.9s forwards; transform-origin: 80% 100%; }
      #tail { animation: fade 300ms linear 700ms both, leave 400ms linear 6.9s forwards; }
      .in, .rise { animation: rise 700ms ${EASE_OUT} 900ms both, leave 400ms linear 6.9s forwards; }
      .slide { animation: slide 700ms ${EASE_OUT} 1s both, leave 400ms linear 6.9s forwards; }
      #octopus { animation: peek 700ms ${POP} 1.9s both, leave 400ms linear 6.9s forwards; }
      #emiliaWave { animation: rise 700ms ${EASE_OUT} 1.2s both, leave 400ms linear 6.9s forwards; }
      .character img { transform-origin: 50% 100%; animation: sway 2s ease-in-out 2.6s 2; }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes slide { from { opacity: 0; transform: translateX(-40px); } to { opacity: 1; transform: none; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
      @keyframes peek { from { opacity: 0; transform: translateY(70%); } 20% { opacity: 1; } to { opacity: 1; transform: none; } }
      @keyframes sway { 25% { transform: rotate(-3deg); } 75% { transform: rotate(3deg); } }
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes leave { to { opacity: 0; } }`;
}

function composeSponsors(input: TemplateInput): string {
  const { format, fields, images, brand } = input;
  const logos = logosOf(images);
  const layout = sponsorsLayout(format, fields, logos.length);
  const target = qrTarget(fields);
  const surface = fields.logoSurface ?? "light";
  const cards = logos.map((logo, index) => {
    const card = layout.cards[index] ?? NOWHERE;
    const { left, top, ...size } = placeLogo(logo, card);
    // The card's border takes three units of the inside.
    const placed = { left: left - 3, top: top - 3, ...size };
    return `<div id="card-${index}" class="logo ${surface}" style="${at(card)}">${img(brand, logo, placed, `logo-${index}`)}</div>`;
  });
  const stage = `
      ${galleries(brand, layout.canvas)}
      <div id="frame" style="${at(layout.frame)}"></div>
      ${character(brand, "octopus", layout.octopus)}
      ${cards.join("\n      ")}
      ${header(brand, fields.edition, layout)}
      ${bubble(fields.headline ?? "", layout.headline.size, layout.bubble)}
      ${fields.lead ? `<p id="lead" class="in" style="${at(layout.lead)};font-size:${px(layout.lead.size)}">${escapeHtml(fields.lead)}</p>` : ""}
      ${target ? qrCard(target, layout.qr) : ""}
      ${addressCard(fields, layout.pill, { labelSize: 28 })}
      ${character(brand, "emiliaWave", layout.emilia)}`;
  return page(input, layout, { duration: DURATION, css: styles(logos.length), stage });
}
