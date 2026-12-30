import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  ADDRESS_CSS,
  addressCard,
  at,
  type Box,
  EDITION_CSS,
  editionTag,
  GALLERIES_OPACITY,
  header,
  huggedCard,
  img,
  LOCKUP,
  legible,
  POSTER,
  px,
  TITLE_CSS,
  title,
  titleIn,
} from "../blocks/poster.js";
import {
  character,
  fitBox,
  galleries,
  page,
  type Scene,
  sceneOf,
  type TextStyle,
} from "../blocks/stage.js";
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
/** How much of Emilia is in front of the card she stands on. */
export const SINK = 0.035;
const LABEL_SIZE = 28;
const TITLE_SIZE = 92;

export interface SponsorsLayout extends Scene {
  frame: Box;
  lockup: Box;
  tag: Box & { size: number };
  title: Box & { size: number };
  lead: Box & { size: number };
  pill: Box;
  emilia: Box;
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
  const { columns, width, height } = sizes.reduce(
    (best, size) => (size.logo > best.logo ? size : best),
    { columns: 1, width: 0, height: 0, logo: 0 },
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

/** The words from the top, as tall as they need, and where what is under them can start. */
function wordsIn(
  fields: Record<string, string>,
  {
    titleHeight,
    leadHeight,
    ...at
  }: Omit<Box, "height"> & { titleHeight: number; leadHeight: number },
) {
  const heading = titleIn(fields.headline ?? "", { ...at, height: titleHeight }, TITLE_SIZE);
  const top = heading.top + heading.height;
  if (!fields.lead) return { title: heading, lead: { ...NOWHERE, size: 1 }, under: top + 24 };
  const lead = { ...at, top: top + 18, height: leadHeight };
  return {
    title: heading,
    lead: { ...lead, size: fitBox(fields.lead, lead, LEAD) },
    under: lead.top + leadHeight + 22,
  };
}

/** The address on its card, or a place on the floor for Emilia when there is none. */
function addressIn(
  fields: Record<string, string>,
  { left, width, bottom }: { left: number; width: number; bottom: number },
  { align, labelSize }: { align: "left" | "center"; labelSize: number },
) {
  if (!(fields.cta ?? fields.infoLabel)) {
    return { pill: NOWHERE, perch: { x: left + width / 2, y: bottom } };
  }
  const box = { left, width, top: bottom - PILL_HEIGHT, height: PILL_HEIGHT };
  const pill = huggedCard(fields, box, labelSize, align);
  return { pill, perch: { x: pill.left + pill.width / 2, y: pill.top } };
}

const emiliaOn = ({ x, y }: { x: number; y: number }, height: number): Box => ({
  left: x - (height * EMILIA_RATIO) / 2,
  top: y - height * (1 - SINK),
  width: height * EMILIA_RATIO,
  height,
});

/** The words over Emilia on the left and the logos beside them, as tall as the frame. */
function wideBlocks(fields: Record<string, string>, safe: Box, labelSize: number) {
  const grid = {
    left: safe.left + safe.width * 0.43,
    top: safe.top + 116,
    width: safe.width * 0.57 - INSET,
    height: safe.height - 116 - INSET,
  };
  const left = safe.left + 48;
  const width = grid.left - 40 - left;
  const { under, ...words } = wordsIn(fields, {
    left,
    top: safe.top + 172,
    width,
    titleHeight: 340,
    leadHeight: 60,
  });
  const bottom = safe.top + safe.height - INSET;
  const { pill, perch } = addressIn(fields, { left, width, bottom }, { align: "left", labelSize });
  const height = Math.min(400, perch.y - under);
  // She can be wider than a short address, but not past the start of the words.
  const x = Math.max(perch.x, left + (height * EMILIA_RATIO) / 2);
  return { ...words, pill, emilia: emiliaOn({ ...perch, x }, height), grid };
}

/** Words, logos and Emilia on the address card, one under the other. */
function stackBlocks(fields: Record<string, string>, safe: Box, isSquare: boolean) {
  const left = safe.left + 48;
  const width = safe.width - 96;
  const { under, ...words } = wordsIn(fields, {
    left,
    top: safe.top + 164,
    width,
    titleHeight: isSquare ? 190 : 260,
    leadHeight: 58,
  });
  const bottom = safe.top + safe.height - INSET;
  const { pill, perch } = addressIn(
    fields,
    { left, width, bottom },
    { align: "center", labelSize: LABEL_SIZE },
  );
  const height = isSquare ? 130 : Math.min(190, Math.max(140, safe.height * 0.12));
  return {
    ...words,
    pill,
    emilia: emiliaOn(perch, height),
    grid: {
      left: safe.left + INSET,
      top: under,
      width: safe.width - 2 * INSET,
      height: perch.y - height - 30 - under,
    },
  };
}

export function sponsorsLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
  count: number,
): SponsorsLayout {
  const scene = sceneOf(format, { side: 1200, stack: 1080 });
  const { safe, arrangement } = scene;
  const { grid, ...blocks } =
    arrangement === "wide"
      ? wideBlocks(fields, safe, legible(LABEL_SIZE, scene.scale))
      : stackBlocks(fields, safe, arrangement === "side");
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  return {
    ...scene,
    ...blocks,
    lockup,
    tag: editionTag(fields.edition, lockup, safe.left + safe.width),
    frame: { left: safe.left, top: safe.top + 68, width: safe.width, height: safe.height - 68 },
    cards: gridOf(count, grid),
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
      [id^="gallery-"] { opacity: ${GALLERIES_OPACITY}; }
      #frame { border: 3px solid ${c.ink}; border-radius: 44px; }
      .logo { border: 3px solid ${c.ink}; border-radius: 28px; background: #ffffff; }
      .logo.dark { background: ${c.ink}; box-shadow: inset 0 0 0 4px ${c.cream}; }
      .logo img { object-fit: contain; }
      ${EDITION_CSS}
      ${TITLE_CSS}
      ${ADDRESS_CSS}
      #lead { font-family: Inter, sans-serif; font-weight: 400; line-height: ${LEAD.lineHeight}; }
      /* Everything enters by 2.6 s and is gone by 7.4 s, so the last frame is the first. */
      .logo { animation: pop 600ms ${POP} both, leave 400ms linear 6.9s forwards; }
      ${delays.join("\n      ")}
      .in { animation: rise 700ms ${EASE_OUT} 400ms both, leave 400ms linear 6.9s forwards; }
      .slide { animation: slide 700ms ${EASE_OUT} 1s both, leave 400ms linear 6.9s forwards; }
      #emiliaWave { animation: rise 700ms ${EASE_OUT} 1.2s both, leave 400ms linear 6.9s forwards; }
      .character img { transform-origin: 50% 100%; animation: sway 2s ease-in-out 2.6s 2; }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes slide { from { opacity: 0; transform: translateX(-40px); } to { opacity: 1; transform: none; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
      @keyframes sway { 25% { transform: rotate(-3deg); } 75% { transform: rotate(3deg); } }
      @keyframes leave { to { opacity: 0; } }`;
}

function composeSponsors(input: TemplateInput): string {
  const { format, fields, images, brand } = input;
  const logos = logosOf(images);
  const layout = sponsorsLayout(format, fields, logos.length);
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
      ${cards.join("\n      ")}
      ${header(brand, fields.edition, layout)}
      ${title(fields.headline ?? "", layout.title)}
      ${fields.lead ? `<p id="lead" class="in" style="${at(layout.lead)};font-size:${px(layout.lead.size)}">${escapeHtml(fields.lead)}</p>` : ""}
      ${addressCard(fields, layout.pill, { labelSize: legible(LABEL_SIZE, layout.scale) })}
      ${character(brand, "emiliaWave", layout.emilia)}`;
  return page(input, layout, { duration: DURATION, css: styles(logos.length), stage });
}
