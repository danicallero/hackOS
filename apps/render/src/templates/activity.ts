import type { CampaignFormat } from "@hackos/shared/campaign-render";
import {
  type Canvas,
  canvasAt,
  clamp,
  type Fitted,
  figure,
  fitText,
  flyingGull,
  gullHeight,
  safeSize,
  sceneDocument,
  textBlock,
} from "../blocks/canvas.js";
import {
  ADDRESS_CSS,
  addressCard,
  at,
  type Box,
  EDITION_CSS,
  editionTag,
  header,
  img,
  LOCKUP,
  need,
  POSTER,
  px,
  qrCard,
} from "../blocks/poster.js";
import { qrTarget } from "../blocks/qr.js";
import { fitSize, textWidth } from "../blocks/text-fit.js";
import { ICONS } from "./announcement.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
/** The ticket is out and the cast has settled; nothing has started to leave. */
const STILL_AT = 4;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.9, 0.4)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/**
 * #1420: one activity of the event, as a ticket. Its navy stub says when and where, larger
 * than anything else, and never leaves the screen; the rest of the ticket (what it is and
 * who gives it) comes out of the stub and goes back in, so the MP4 loops.
 */
export const activityTemplate: CampaignTemplate = {
  id: "activity",
  version: 1,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  requiredFields: ["title", "day", "time", "place"],
  optionalFields: ["kind", "speaker", "role", "lead", "edition", "infoLabel", "cta", "qr"],
  optionalImages: ["photo"],
  fieldMaxLength: {
    title: 60,
    day: 18,
    time: 13,
    place: 32,
    kind: 20,
    speaker: 36,
    role: 48,
    lead: 110,
    edition: 14,
    infoLabel: 24,
    cta: 24,
    qr: 120,
  },
  compose: composeActivity,
};

const LINE = { day: 1.15, time: 1.02, place: 1.18, title: 1.12, speaker: 1.15, role: 1.25 };
const LEAD_LINE = 1.36;
const KIND = { size: 34, height: 58, padding: 26, letterSpacing: 0.04 };
const STUB_GAP = 14;
const BODY_GAP = 24;
/** The map icon before the place and its gap, as multiples of the text size. */
const PIN = 1.3;
const PILL_HEIGHT = 107;
const INFO_LABEL = 28;
const CRAB_RATIO = 1145 / 554;
const SHRIMP_RATIO = 642 / 359;
const OCTOPUS_RATIO = 946 / 996;
const SCALLOP_RATIO = 531 / 486;
/** How much of the crab shows over the ticket when it looks out from behind. */
const PEEK = 0.68;
/** The poster's shrimp stands a little inside the top edge of the QR card. */
const PERCH = 0.8;

export interface Stub {
  box: Box;
  padding: number;
  day: Fitted;
  time: Fitted;
  place: Fitted;
}

export interface Body {
  box: Box;
  padding: { x: number; top: number; bottom: number };
  kind: { width: number; size: number } | null;
  title: Fitted;
  /** Zero without a photo. */
  photo: number;
  speaker: Fitted;
  role: Fitted;
  /** The row of the person, or of the two mascots that take it when there is nobody. */
  row: number;
}

export interface ActivityLayout extends Canvas {
  arrangement: "wide" | "side" | "stack";
  frame: Box;
  lockup: Box;
  tag: Box & { size: number };
  ticket: { box: Box; axis: "x" | "y"; stub: Stub; body: Body };
  lead: Box & { fitted: Fitted };
  pill: Box;
  qr: Box;
  shrimp: Box | null;
  crab: Box;
  /** In front, holding the ticket up, or looking out from behind it. */
  crabHolds: boolean;
  gull: Box | null;
}

function stubIn(box: Box, fields: Record<string, string>): Stub {
  const padding = 48;
  const width = box.width - 2 * padding;
  const room = box.height - 2 * 32 - 2 * STUB_GAP;
  const place = placeIn(fields.place ?? "", width, room * 0.28);
  const day = fitText("interBold", (fields.day ?? "").toUpperCase(), {
    max: 104,
    width,
    height: room * 0.24,
    line: LINE.day,
    lines: 1,
  });
  const time = fitText("arvoBold", fields.time ?? "", {
    max: 330,
    width,
    height: room - place.height - day.height,
    line: LINE.time,
  });
  return { box, padding, day, time, place };
}

/** The icon grows with the text, so its part of the line is known once the size is. */
function placeIn(text: string, width: number, height: number): Fitted {
  const at = (max: number) =>
    fitText("arvoBold", text, {
      max,
      width: width - max * PIN,
      height,
      line: LINE.place,
      lines: 2,
    });
  let max = 62;
  while (max > 1 && at(max).size < max) max -= 1;
  return at(max);
}

function kindTag(kind: string | undefined, room: number) {
  if (!kind) return null;
  const text = kind.toUpperCase();
  const { letterSpacing, padding } = KIND;
  const size = fitSize("interBold", text, {
    max: KIND.size,
    room: room - 2 * padding,
    letterSpacing,
  });
  return { size, width: textWidth("interBold", text, letterSpacing) * size + 2 * padding };
}

function bodyIn(box: Box, fields: Record<string, string>, hasPhoto: boolean, bottom: number): Body {
  const padding = { x: 44, top: 44, bottom };
  const width = box.width - 2 * padding.x;
  const height = box.height - padding.top - padding.bottom;
  const row = clamp(height * 0.36, 104, 240);
  const photo = hasPhoto ? row * 0.9 : 0;
  const words = width - (photo > 0 ? photo + 24 : 0);
  const speaker = fitText("interBold", fields.speaker ?? "", {
    max: 54,
    width: words,
    height: row * (fields.role ? 0.45 : 1),
    line: LINE.speaker,
  });
  const role = fitText("interRegular", fields.role ?? "", {
    max: 38,
    width: words,
    height: row - speaker.height - 6,
    line: LINE.role,
  });
  const kind = kindTag(fields.kind, width);
  const title = fitText("arvoBold", fields.title ?? "", {
    max: 170,
    width,
    height: height - row - BODY_GAP - (kind ? KIND.height + BODY_GAP : 0),
    line: LINE.title,
  });
  return { box, padding, kind, title, photo, speaker, role, row };
}

/** The stub first: on the left of a lying ticket, on top of a standing one. */
function ticketIn(
  box: Box,
  axis: "x" | "y",
  fields: Record<string, string>,
  { hasPhoto, bottom }: { hasPhoto: boolean; bottom: number },
): ActivityLayout["ticket"] {
  const [stub, body] =
    axis === "x"
      ? splitAcross(box, clamp(box.width * 0.45, 490, 640))
      : splitDown(box, box.height * 0.5);
  return {
    box,
    axis,
    stub: stubIn(stub, fields),
    body: bodyIn(body, fields, hasPhoto, bottom),
  };
}

const splitAcross = (box: Box, first: number): [Box, Box] => [
  { ...box, width: first },
  { ...box, left: box.left + first, width: box.width - first },
];

const splitDown = (box: Box, first: number): [Box, Box] => [
  { ...box, height: first },
  { ...box, top: box.top + first, height: box.height - first },
];

const perched = (card: Box, width: number): Box => ({
  left: card.left + 8,
  top: card.top - (width / SHRIMP_RATIO) * PERCH,
  width,
  height: width / SHRIMP_RATIO,
});

const leadIn = (lead: string | undefined, box: Box, max: number) => ({
  ...box,
  fitted: fitText("interRegular", lead ?? "", { ...box, max, line: LEAD_LINE }),
});

interface Given {
  hasPhoto: boolean;
  hasQr: boolean;
  hasPill: boolean;
}

/** The QR code in a column on the right; the crab stands on the frame and holds the ticket. */
function wideBlocks(fields: Record<string, string>, safe: Box, given: Given) {
  const right = safe.left + safe.width - 58;
  const bottom = safe.top + safe.height;
  const left = safe.left + 58;
  const lockup = { left, top: safe.top, ...LOCKUP };
  const column = given.hasQr ? 420 : 0;
  const pillWidth = given.hasPill ? 420 : 0;
  const pill = {
    left: right - pillWidth,
    top: bottom - 40 - PILL_HEIGHT,
    width: pillWidth,
    height: PILL_HEIGHT,
  };
  const qr = {
    left: right - column,
    top: (given.hasPill ? pill.top - 24 : bottom - 40) - column,
    width: column,
    height: column,
  };
  const ticketRight = right - (column > 0 ? column + 48 : 0);
  const box = { left, top: safe.top + 172, width: ticketRight - left, height: 556 };
  // Without a QR code the address goes under the ticket, and the crab leaves it its place.
  const crabRight = given.hasPill && !given.hasQr ? pill.left - 24 : ticketRight - 24;
  const crabTop = box.top + box.height - 52;
  const crabHeight = bottom - crabTop + 4;
  const crab = {
    left: crabRight - crabHeight * CRAB_RATIO,
    top: crabTop,
    width: crabHeight * CRAB_RATIO,
    height: crabHeight,
  };
  const leadTop = box.top + box.height + 32;
  const gullWidth = 210;
  return {
    lockup,
    tag: editionTag(fields.edition, lockup, right - 420),
    ticket: ticketIn(box, "x", fields, { hasPhoto: given.hasPhoto, bottom: 72 }),
    lead: leadIn(
      fields.lead,
      { left, top: leadTop, width: crab.left - 24 - left, height: bottom - 36 - leadTop },
      42,
    ),
    pill,
    qr,
    shrimp: given.hasQr ? perched(qr, 230) : null,
    crab,
    crabHolds: true,
    gull: {
      left: right - gullWidth - 40,
      top: safe.top - 4,
      width: gullWidth,
      height: gullHeight(gullWidth),
    },
  };
}

/** The ticket across the whole piece, with the crab behind it, and the rest in a row under it. */
function stackBlocks(fields: Record<string, string>, safe: Box, axis: "x" | "y", given: Given) {
  const right = safe.left + safe.width - 36;
  const bottom = safe.top + safe.height - 36;
  const left = safe.left + 36;
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  const row = rowHeight(fields, safe, axis, given);
  const side = given.hasQr ? row : 0;
  const qr = { left: right - side, top: bottom - side, width: side, height: side };
  const wordsWidth = right - left - (side > 0 ? side + 36 : 0);
  const pill = {
    left,
    top: bottom - PILL_HEIGHT,
    width: Math.min(wordsWidth, 560),
    height: PILL_HEIGHT,
  };
  // Shorter pieces keep that height for the ticket, where the time gets its size.
  const shrimp = side > 0 && safe.height > 1700 ? perched(qr, side * 0.62) : null;
  const crabWidth = clamp(safe.height * 0.3, 380, 520);
  const crab = {
    left: right - crabWidth - 30,
    top: safe.top + LOCKUP.height + 6,
    width: crabWidth,
    height: crabWidth / CRAB_RATIO,
  };
  const top = crab.top + crab.height * PEEK;
  const underTicket = shrimp ? shrimp.top - 16 : bottom - row - 32;
  const box = { left, top, width: right - left, height: (row > 0 ? underTicket : bottom) - top };
  const ticket = ticketIn(box, axis, fields, { hasPhoto: given.hasPhoto, bottom: 44 });
  const leadTop = box.top + box.height + 32;
  const leadBottom = given.hasPill ? pill.top - 20 : bottom;
  return {
    lockup,
    tag: editionTag(fields.edition, lockup, safe.left + safe.width),
    ticket,
    lead: leadIn(
      fields.lead,
      { left: left + 12, top: leadTop, width: wordsWidth - 12, height: leadBottom - leadTop },
      46,
    ),
    pill,
    qr,
    shrimp,
    crab,
    crabHolds: false,
    gull: gullOnStub(ticket.stub),
  };
}

function rowHeight(fields: Record<string, string>, safe: Box, axis: "x" | "y", given: Given) {
  const full = axis === "y" ? clamp(safe.height * 0.19, 260, 340) : 280;
  if (given.hasQr) return full;
  const words = fields.lead ? 170 : 0;
  return words + (given.hasPill ? PILL_HEIGHT : 0);
}

/** The gull flies over the stub when the day and the time leave it enough of their lines. */
function gullOnStub({ box, padding, day, time }: Stub): Box | null {
  const taken = Math.max(
    textWidth("interBold", day.text) * day.size,
    textWidth("arvoBold", time.text) * time.size,
  );
  const free = box.width - 2 * padding - taken - 24;
  if (free < 200) return null;
  const width = Math.min(free, 300);
  return {
    left: box.left + box.width - padding - width + 12,
    top: box.top + 40,
    width,
    height: gullHeight(width),
  };
}

const arrangementOf = (ratio: number): ActivityLayout["arrangement"] => {
  if (ratio > 1.5) return "wide";
  return ratio > 0.9 ? "side" : "stack";
};

function scaleOf(format: CampaignFormat, arrangement: ActivityLayout["arrangement"]) {
  const { width, height } = safeSize(format);
  if (arrangement === "wide") return Math.min(width / 1796, height / 978);
  if (arrangement === "side") return Math.min(width / 1180, height / 1180);
  return Math.min(width / 1080, height / 1380);
}

export function activityLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
  hasPhoto: boolean,
): ActivityLayout {
  const arrangement = arrangementOf(format.width / format.height);
  const canvas = canvasAt(format, scaleOf(format, arrangement));
  const { safe } = canvas;
  const given = {
    hasPhoto,
    hasQr: qrTarget(fields) !== null,
    hasPill: Boolean(fields.cta ?? fields.infoLabel),
  };
  const blocks =
    arrangement === "wide"
      ? wideBlocks(fields, safe, given)
      : stackBlocks(fields, safe, arrangement === "side" ? "x" : "y", given);
  return {
    ...canvas,
    arrangement,
    frame: { ...safe, top: safe.top + 68, height: safe.height - 68 },
    ...blocks,
  };
}

const n = (value: number) => Math.round(value * 10) / 10;

/**
 * A half of the ticket: its outer corners are rounded and the two on the seam are cut in,
 * which is what makes it read as a ticket. Corners go clockwise from the top left.
 */
function halfPath({ width: w, height: h }: Box, cut: [boolean, boolean, boolean, boolean]) {
  const r = 34;
  const arc = (index: number, x: number, y: number) =>
    `A${r} ${r} 0 0 ${cut[index] ? 0 : 1} ${n(x)} ${n(y)}`;
  return `M${r} 0H${n(w - r)}${arc(1, w, r)}V${n(h - r)}${arc(2, w - r, h)}H${r}${arc(3, 0, h - r)}V${r}${arc(0, r, 0)}Z`;
}

function half(id: string, box: Box, cut: [boolean, boolean, boolean, boolean], content: string) {
  const local = { left: 0, top: 0, width: box.width, height: box.height };
  return `<div id="${id}" class="half" style="${at(local)}"><svg viewBox="0 0 ${n(box.width)} ${n(box.height)}"><path d="${halfPath(box, cut)}"/></svg>${content}</div>`;
}

const MAP = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.place}</svg>`;

function stubHalf({ stub, axis }: ActivityLayout["ticket"]): string {
  const { box, padding, day, time, place } = stub;
  const cut: [boolean, boolean, boolean, boolean] =
    axis === "x" ? [false, true, true, false] : [false, false, true, true];
  const words = `<div class="words" style="padding:0 ${px(padding)}">${textBlock("day", day)}${textBlock("time", time)}<div id="where" style="font-size:${px(place.size)}">${MAP}${textBlock("place", place)}</div></div>`;
  return `<div id="stub-place" style="${at(box)}">${half("stub", box, cut, words)}</div>`;
}

function person(input: TemplateInput, body: Body): string {
  const { photo } = input.images;
  const circle = photo
    ? `<img id="photo" src="${input.brand.use(photo).src}" style="width:${px(body.photo)};height:${px(body.photo)}" alt="" />`
    : "";
  return `${circle}<div>${textBlock("speaker", body.speaker)}${textBlock("role", body.role)}</div>`;
}

/** Nobody to show, as in a dinner or a tournament: the octopus and the scallop come instead. */
function mascots({ brand }: TemplateInput, { box, padding, row }: Body): string {
  const height = row + padding.bottom - 14;
  const bottom = box.height - 6;
  const scallopHeight = height * 0.62;
  const octopus = {
    left: box.width - padding.x - height * OCTOPUS_RATIO,
    top: bottom - height,
    width: height * OCTOPUS_RATIO,
    height,
  };
  const scallop = {
    left: octopus.left - scallopHeight * SCALLOP_RATIO - 12,
    top: bottom - scallopHeight,
    width: scallopHeight * SCALLOP_RATIO,
    height: scallopHeight,
  };
  return `${figure(brand, "characters", "scallop", scallop)}${figure(brand, "characters", "octopus", octopus)}`;
}

function bodyHalf(input: TemplateInput, { body, axis }: ActivityLayout["ticket"]): string {
  const { box, padding, kind, title, row } = body;
  const { fields, images } = input;
  const cut: [boolean, boolean, boolean, boolean] =
    axis === "x" ? [true, false, false, true] : [true, true, false, false];
  const tag = kind
    ? `<div id="kind" style="width:${px(kind.width)};font-size:${px(kind.size)}">${escapeHtml(fields.kind ?? "")}</div>`
    : "";
  const somebody = Boolean(fields.speaker ?? fields.role ?? images.photo);
  const last = `<div id="person" style="height:${px(row)}">${somebody ? person(input, body) : ""}</div>`;
  const words = `<div class="words" style="padding:${px(padding.top)} ${px(padding.x)} ${px(padding.bottom)}">${tag}${textBlock("title", title)}${last}</div>${somebody ? "" : mascots(input, body)}`;
  // The window keeps the body out of sight until it leaves the stub.
  return `<div id="body-window" class="${axis}" style="${at(box)}">${half("body", box, cut, words)}</div>`;
}

/** A Coruña's galleries along the bottom edge, behind everything. */
function galleries({ brand }: TemplateInput, { canvas }: Canvas): string {
  const asset = need(brand.library.illustrations, "gallery2", brand.library);
  const count = Math.max(1, Math.round(canvas.width / 900));
  const width = canvas.width / count;
  const height = (width * asset.height) / asset.width;
  return Array.from({ length: count }, (_, index) =>
    img(
      brand,
      asset,
      { left: index * width, top: canvas.height - height, width, height },
      `gallery-${index}`,
    ),
  ).join("");
}

function styles(): string {
  const c = POSTER;
  return `[id^="gallery-"] { opacity: 0.26; }
      #frame { border: 3px solid ${c.ink}; border-radius: 44px; }
      ${EDITION_CSS}
      ${ADDRESS_CSS}
      .half { position: absolute; }
      .half > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; stroke: ${c.ink}; stroke-width: 4; }
      #stub > svg { fill: ${c.ink}; }
      #body > svg { fill: ${c.cream}; }
      .words { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: center; }
      #stub { color: ${c.cream}; }
      #stub .words { gap: ${px(STUB_GAP)}; }
      #day { font-weight: 700; line-height: ${LINE.day}; color: ${c.sky}; }
      #time { font-family: Arvo, serif; font-weight: 700; line-height: ${LINE.time}; }
      #where { display: flex; align-items: flex-start; gap: 0.25em; }
      #where svg { flex: none; width: 1.05em; height: 1.18em; fill: none; stroke: ${c.sky}; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      #place { font-family: Arvo, serif; font-weight: 700; line-height: ${LINE.place}; }
      #body .words { justify-content: space-between; }
      #kind { display: flex; align-items: center; justify-content: center; flex: none; height: ${px(KIND.height)};
        border-radius: 999px; background: ${c.sky}; font-weight: 700; text-transform: uppercase;
        letter-spacing: ${KIND.letterSpacing}em; white-space: nowrap; }
      #title { font-family: Arvo, serif; font-weight: 700; line-height: ${LINE.title}; text-wrap: balance; margin: auto 0; }
      #person { flex: none; display: flex; align-items: center; gap: 24px; }
      #photo { flex: none; border-radius: 50%; border: 4px solid ${c.ink}; object-fit: cover; }
      #speaker { font-weight: 700; line-height: ${LINE.speaker}; }
      #role { line-height: ${LINE.role}; margin-top: 6px; }
      #lead { line-height: ${LEAD_LINE}; }
      /* Motion: the stub is on screen from the first frame to the last. The ticket comes out
         of it, the rest arrives, and from 6.9 s all of it goes back in the opposite order. */
      #body-window { overflow: hidden; }
      #body-window.x { clip-path: inset(-10px -10px -10px 0); overflow: visible; }
      #body-window.y { clip-path: inset(0 -10px -10px -10px); overflow: visible; }
      #body { animation: out-x 900ms ${EASE_OUT} 300ms both, in-x 500ms ${EASE_IN} 7.3s forwards; }
      .y #body { animation-name: out-y, in-y; }
      #lead { animation: rise 600ms ${EASE_OUT} 1s both, leave 400ms linear 6.9s forwards; }
      .rise { animation: rise 600ms ${EASE_OUT} 1.1s both, leave 400ms linear 6.9s forwards; }
      .slide { animation: rise 600ms ${EASE_OUT} 1.2s both, leave 400ms linear 6.9s forwards; }
      #crab { animation: climb 700ms ${POP} 1.2s both, duck 400ms ${EASE_IN} 6.9s forwards; }
      #shrimp { animation: rise 600ms ${POP} 1.6s both, leave 400ms linear 6.9s forwards; }
      #gull .art { animation: glide 2s ease-in-out 0s 4; }
      #crab-art, #shrimp-art, #octopus-art, #scallop-art { transform-origin: 50% 100%; animation: sway 2s ease-in-out 2.4s 2; }
      @keyframes out-x { from { transform: translateX(-102%); } to { transform: none; } }
      @keyframes in-x { to { transform: translateX(-102%); } }
      @keyframes out-y { from { transform: translateY(-102%); } to { transform: none; } }
      @keyframes in-y { to { transform: translateY(-102%); } }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes climb { from { opacity: 0; transform: translateY(60%); } 30% { opacity: 1; } to { opacity: 1; transform: none; } }
      @keyframes duck { 70% { opacity: 1; } to { opacity: 0; transform: translateY(60%); } }
      @keyframes glide { 50% { transform: translateY(-14px); } }
      @keyframes sway { 25% { transform: rotate(-2deg); } 75% { transform: rotate(2deg); } }
      @keyframes leave { to { opacity: 0; } }`;
}

function composeActivity(input: TemplateInput): string {
  const { format, fields, images, brand } = input;
  const layout = activityLayout(format, fields, Boolean(images.photo));
  const { ticket, lead, gull } = layout;
  const target = qrTarget(fields);
  const crab = figure(brand, "characters", "crab", layout.crab);
  const bird = gull ? flyingGull(brand, "gull", gull, { seconds: DURATION }) : "";
  const stage = `${galleries(input, layout)}
      <div id="frame" style="${at(layout.frame)}"></div>
      ${header(brand, fields.edition, layout)}
      ${layout.crabHolds ? "" : crab}
      ${bodyHalf(input, ticket)}
      ${stubHalf(ticket)}
      ${bird}
      ${textBlock("lead", lead.fitted, lead)}
      ${target ? qrCard(target, layout.qr) : ""}
      ${layout.shrimp ? figure(brand, "characters", "shrimp", layout.shrimp) : ""}
      ${addressCard(fields, layout.pill, { labelSize: INFO_LABEL })}
      ${layout.crabHolds ? crab : ""}`;
  return sceneDocument(input, layout, {
    seconds: DURATION,
    sky: `linear-gradient(180deg, ${POSTER.skyTop} 0%, ${POSTER.sky} 100%)`,
    css: styles(),
    stage,
  });
}
