import type { CampaignFormat } from "@hackos/shared/campaign-render";
import {
  ADDRESS_CSS,
  addressCard,
  at,
  type Box,
  editionTag,
  header,
  huggedCard,
  img,
  LOCKUP,
  legible,
  need,
  POSTER,
  px,
  qrCard,
} from "../blocks/poster.js";
import { qrTarget } from "../blocks/qr.js";
import {
  type Arrangement,
  character,
  fitBox,
  galleries,
  linesHeight,
  page,
  type Scene,
  sceneOf,
  type TextStyle,
} from "../blocks/stage.js";
import { fitSize, textWidth } from "../blocks/text-fit.js";
import type { BrandStage } from "../brand/library.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;

/** Each level has its own sign shape and character, so the color is never the only cue. */
interface Level {
  fill: string;
  text: string;
  sign: string;
  /** Where its head and its feet are, as parts of its width. */
  character: { name: string; ratio: number; head: number; feet: number };
}

const YELLOW = "#f7d06a";

const LEVELS = {
  info: {
    fill: POSTER.cream,
    text: POSTER.ink,
    sign: `<circle cx="50" cy="50" r="46" fill="${POSTER.ink}"/><path d="M42 45h9v28M40 73h22" fill="none" stroke="${POSTER.cream}" stroke-width="9"/><circle cx="50" cy="28" r="6.5" fill="${POSTER.cream}"/>`,
    character: { name: "emilia", ratio: 559 / 1331, head: 0.3, feet: 0.5 },
  },
  change: {
    fill: YELLOW,
    text: POSTER.ink,
    sign: `<rect x="17" y="17" width="66" height="66" rx="9" transform="rotate(45 50 50)" fill="${POSTER.ink}"/><path d="M29 41h40M58 29l12 12-12 12M71 61H31M42 49 30 61l12 12" fill="none" stroke="${YELLOW}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>`,
    character: { name: "emiliaWave", ratio: 700 / 821, head: 0.1, feet: 0.26 },
  },
  urgent: {
    fill: POSTER.red,
    text: POSTER.cream,
    sign: `<path d="M50 10 94 87H6Z" fill="${POSTER.cream}" stroke="${POSTER.cream}" stroke-width="10" stroke-linejoin="round"/><path d="M50 36v25" stroke="${POSTER.red}" stroke-width="11" stroke-linecap="round"/><circle cx="50" cy="77" r="6.5" fill="${POSTER.red}"/>`,
    character: { name: "crab", ratio: 1145 / 554, head: 0.5, feet: 0.5 },
  },
} as const satisfies Record<string, Level>;

export type NoticeLevel = keyof typeof LEVELS;
export const NOTICE_LEVELS = Object.keys(LEVELS) as NoticeLevel[];

const levelOf = (fields: Record<string, string>): NoticeLevel =>
  NOTICE_LEVELS.find((level) => level === fields.level) ?? "info";

/**
 * #1420, H50: an operational notice during the event. The words are there from the first
 * frame to the last: someone who looks up at a screen must never find it empty, so only the
 * sign and the character move, in cycles that end where they started.
 */
export const noticeTemplate: CampaignTemplate = {
  id: "notice",
  version: 2,
  durationSeconds: DURATION,
  stillAtSeconds: 4,
  requiredFields: ["headline", "level"],
  optionalFields: ["label", "detail", "place", "time", "infoLabel", "cta", "qr"],
  fieldMaxLength: {
    headline: 48,
    label: 24,
    detail: 100,
    place: 32,
    time: 24,
    infoLabel: 24,
    cta: 24,
    qr: 120,
  },
  fieldValues: { level: NOTICE_LEVELS },
  sampleFields: {
    headline: "El taller de Rust cambia de aula",
    level: "change",
    label: "Cambio de aula",
    detail: "Empieza a la misma hora y no hace falta volver a apuntarse.",
    place: "Aula 2.1",
    time: "17:30",
  },
  compose: composeNotice,
};

const HEADLINE: TextStyle = { font: "arvoBold", max: 160, lineHeight: 1.06 };
const DETAIL: TextStyle = { font: "interSemibold", max: 54, lineHeight: 1.28 };
const FACT: TextStyle = { font: "arvoBold", max: 92, lineHeight: 1.12 };
const LABEL_SIZE = 50;
const LABEL_HEIGHT = 60;
const PILL_HEIGHT = 107;
const LABEL_CARD_SIZE = 28;
const GAP = 24;
const PAD = 52;
/** The icon and the padding around the words of a fact card. */
export const FACT_ASIDE = 136;
/** Boxes are drawn in whole units, so one can end up a little narrower than measured. */
const ROUNDING = 4;

type Text = Box & { size: number };

export interface NoticeLayout extends Scene {
  lockup: Box;
  panel: Box;
  sign: Box;
  label: Text;
  headline: Text;
  detail: Text;
  facts: (Text & { name: "place" | "time" })[];
  pill: Box;
  qr: Box;
  character: Box;
  streetlight: Box;
}

const NOWHERE: Box = { left: 0, top: 0, width: 0, height: 0 };

const panelInside = ({ left, top, width, height }: Box) => ({
  left: left + PAD,
  right: left + width - PAD,
  top: top + 92,
  bottom: top + height - 36,
});

/** The sign beside the words when wide, or over them with the label at its side. */
function signAndLabel(fields: Record<string, string>, panel: Box, wide: boolean) {
  const { left, right, top, bottom } = panelInside(panel);
  const size = wide ? 250 : 150;
  const signTop = wide ? (top + bottom - size) / 2 : top;
  const labelLeft = left + size + (wide ? 44 : 30);
  const label = {
    left: labelLeft,
    top: wide ? top : top + (size - LABEL_HEIGHT) / 2,
    width: right - labelLeft,
    height: fields.label ? LABEL_HEIGHT : 0,
  };
  return {
    sign: { left, top: signTop, width: size, height: size },
    label: {
      ...label,
      size: fitSize("interBold", (fields.label ?? "").toUpperCase(), {
        max: LABEL_SIZE,
        room: label.width,
        letterSpacing: 0.04,
      }),
    },
  };
}

/** The words of the panel: the detail takes what it needs and the headline all the rest. */
function panelText(fields: Record<string, string>, panel: Box, arrangement: Arrangement) {
  const wide = arrangement === "wide";
  const { sign, label } = signAndLabel(fields, panel, wide);
  const { left: inner, right, top, bottom } = panelInside(panel);
  const left = wide ? label.left : inner;
  const width = right - left;
  const detail = fields.detail ?? "";
  const detailSize = fitBox(detail, { width, height: (bottom - top) * 0.3 }, DETAIL);
  const detailHeight = detail ? linesHeight(detail, detailSize, width, DETAIL) : 0;
  const underLabel = label.height > 0 ? label.top + label.height + 12 : top;
  const headlineTop = wide ? underLabel : top + sign.height + 20;
  const headline = {
    left,
    top: headlineTop,
    width,
    height: bottom - detailHeight - (detail ? 20 : 0) - headlineTop,
  };
  const words = (fields.headline ?? "").toUpperCase();
  return {
    sign,
    label,
    headline: { ...headline, size: fitBox(words, headline, HEADLINE) },
    detail: { left, top: bottom - detailHeight, width, height: detailHeight, size: detailSize },
  };
}

const factNames = (fields: Record<string, string>) =>
  (["place", "time"] as const).filter((name) => fields[name]);

/**
 * Side by side, or one over the other where a column would be too narrow. Each card hugs its
 * words; only when they read larger on several lines do the cards share the whole place.
 */
function factCards(fields: Record<string, string>, box: Box, columns: boolean) {
  const names = factNames(fields);
  const gaps = GAP * (names.length - 1);
  const share = (whole: number, split: boolean) =>
    split ? (whole - gaps) / Math.max(1, names.length) : whole;
  const width = share(box.width, columns);
  const height = share(box.height, !columns);
  const room = { width: width - FACT_ASIDE, height: height - 24 };
  const words = names.map((name) => textWidth(FACT.font, fields[name] ?? ""));
  const wrapped = Math.min(...names.map((name) => fitBox(fields[name] ?? "", room, FACT)));
  const widest = columns ? words.reduce((sum, each) => sum + each, 0) : Math.max(...words);
  const free = columns ? box.width - gaps - names.length * FACT_ASIDE : room.width;
  const oneLine = Math.min(FACT.max, room.height / FACT.lineHeight, (free - ROUNDING) / widest);
  const hugs = oneLine >= wrapped;
  const size = hugs ? Math.floor(oneLine) : wrapped;
  const widthOf = (each: number) => (hugs ? each * size + FACT_ASIDE + ROUNDING : width);
  let { left } = box;
  return names.map((name, index) => {
    const card = {
      name,
      left,
      top: box.top + (columns ? 0 : index * (height + GAP)),
      width: widthOf(columns ? (words[index] ?? 0) : widest),
      height,
      size,
    };
    if (columns) left += card.width + GAP;
    return card;
  });
}

const STREETLIGHT_RATIO = 762.57524 / 801.76925;

/** What goes under the panel with these fields. */
const given = (fields: Record<string, string>) => ({
  hasPill: Boolean(fields.cta || fields.infoLabel),
  hasQr: qrTarget(fields) !== null,
  count: factNames(fields).length,
});

/** The QR card in the bottom right corner, and where what is on its left has to end. */
function qrCorner({ left, top, width, height }: Box, side: number, hasQr: boolean) {
  const right = left + width;
  if (!hasQr) return { qr: NOWHERE, end: right };
  const qr = { left: right - side, top: top + height - side, width: side, height: side };
  return { qr, end: qr.left - GAP };
}

const pillAt = (left: number, bottom: number, width: number): Box => ({
  left,
  top: bottom - PILL_HEIGHT,
  width,
  height: PILL_HEIGHT,
});

const PANEL_GAP = 40;

/** On top of the streetlight, its head at the same distance from the panel in every level. */
function onStreetlight(
  level: NoticeLevel,
  { center, top, floor }: { center: number; top: number; floor: number },
  room: Omit<Box, "left" | "top">,
) {
  const { ratio, feet } = LEVELS[level].character;
  const height = Math.min(room.height, room.width / ratio);
  const width = height * ratio;
  const character = { left: center - width / 2, top, width, height };
  // Tall enough for its foot to be out of the piece.
  const lightHeight = Math.max(560, (floor - top - height) * 1.05);
  const lightWidth = lightHeight * STREETLIGHT_RATIO;
  return {
    character,
    streetlight: {
      left: character.left + width * feet - lightWidth * 0.488,
      top: top + height - lightHeight * 0.027 - 5,
      width: lightWidth,
      height: lightHeight,
    },
  };
}

/** Under the panel, one row: the facts over the address, the character and the QR code. */
function rowBelow(fields: Record<string, string>, { safe, canvas, scale, arrangement }: Scene) {
  const wide = arrangement === "wide";
  const bottom = safe.top + safe.height;
  const { hasPill, hasQr, count } = given(fields);
  const tall = safe.height > 1400 ? [380, 300] : [356, 236];
  const [full = 0, castWidth = 0] = wide ? [hasPill || hasQr ? 296 : 250, 340] : tall;
  const height = count > 0 || hasPill || hasQr ? full : 260;
  const top = bottom - height;
  const { qr, end: castRight } = qrCorner(safe, height, hasQr);
  const width = castRight - castWidth - GAP - safe.left;
  const pillWidth = count > 0 ? width : Math.min(width, 620);
  const pill = hasPill
    ? huggedCard(fields, pillAt(safe.left, bottom, pillWidth), legible(LABEL_CARD_SIZE, scale))
    : NOWHERE;
  const factsBottom = hasPill ? pill.top - GAP : bottom;
  const factsHeight = Math.min(factsBottom - top, wide ? 190 : height);
  return {
    top,
    qr,
    pill,
    facts: factCards(
      fields,
      { left: safe.left, top: factsBottom - factsHeight, width, height: factsHeight },
      wide,
    ),
    ...onStreetlight(
      levelOf(fields),
      { center: castRight - castWidth / 2, top: top + PANEL_GAP, floor: canvas.height },
      {
        width: castWidth,
        height: height - 76 - PANEL_GAP,
      },
    ),
  };
}

export function noticeLayout(format: CampaignFormat, fields: Record<string, string>): NoticeLayout {
  const scene = sceneOf(format, { side: 1200, stack: 1080 });
  const { safe, arrangement } = scene;
  const { top, ...below } = rowBelow(fields, scene);
  const panelTop = safe.top + LOCKUP.height / 2;
  const panel = {
    left: safe.left,
    top: panelTop,
    width: safe.width,
    height: top - PANEL_GAP - panelTop,
  };
  return {
    ...scene,
    lockup: { left: safe.left + PAD, top: safe.top, ...LOCKUP },
    panel,
    ...panelText(fields, panel, arrangement),
    ...below,
  };
}

const FACT_ICONS = {
  place:
    '<path d="M20 10c0 5-8 12-8 12s-8-7-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
  time: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
};

const text = (id: string, value: string | undefined, box: Text) =>
  value
    ? `<div id="${id}" style="${at(box)};font-size:${px(box.size)}"><span>${escapeHtml(value)}</span></div>`
    : "";

function streetlight(brand: BrandStage, { streetlight: light }: NoticeLayout): string {
  const asset = need(brand.library.illustrations, "streetlight", brand.library);
  return img(brand, asset, light, "streetlight");
}

/** The panel speaks for the character under it: the tail ends just over its head. */
function tail({ panel, character: who }: NoticeLayout, level: Level): string {
  const top = panel.top + panel.height - 3;
  const tip = { x: who.left + who.width * level.character.head, y: who.top - 26 };
  const scale = (tip.y - top) / 41;
  const box = { left: tip.x - 76 * scale, top, width: 80 * scale, height: 44 * scale };
  return `<svg id="tail" viewBox="0 0 80 44" style="${at(box)}"><path d="M2 0 C22 16 44 30 76 41 C64 28 58 16 54 0"/></svg>`;
}

function styles(level: Level): string {
  const c = POSTER;
  return `
      [id^="gallery-"] { opacity: 0.32; }
      .card, #panel, .fact { border: 3px solid ${c.ink}; border-radius: 40px; background: ${c.cream}; }
      #panel { background: ${level.fill}; overflow: hidden; }
      #tape { position: absolute; left: 0; right: 0; top: 0; height: 30px; border-bottom: 3px solid ${c.ink};
        background: repeating-linear-gradient(-45deg, ${c.ink} 0 28px, ${YELLOW} 28px 56px); }
      #tail { overflow: visible; fill: ${level.fill}; stroke: ${c.ink}; stroke-width: 3; }
      #qr-code svg { display: block; width: 100%; height: 100%; }
      ${ADDRESS_CSS}
      #sign svg { display: block; width: 100%; height: 100%; overflow: visible; }
      #label, #headline, #detail { color: ${level.text}; display: flex; align-items: center; }
      #headline, #detail { text-wrap: balance; }
      #label { font-weight: 700; line-height: 1.2; letter-spacing: 0.04em; text-transform: uppercase; white-space: nowrap; }
      #headline { font-family: Arvo, serif; font-weight: 700; line-height: ${HEADLINE.lineHeight}; text-transform: uppercase; }
      #detail { font-weight: 600; line-height: ${DETAIL.lineHeight}; }
      .fact { display: flex; align-items: center; gap: 24px; padding: 0 28px; border-radius: 32px;
        font-family: Arvo, serif; font-weight: 700; line-height: ${FACT.lineHeight}; }
      .fact svg { width: 50px; height: 50px; flex: none; fill: none; stroke: ${c.red}; stroke-width: 2.4;
        stroke-linecap: round; stroke-linejoin: round; }
      /* Every cycle fits the 8 seconds a whole number of times, so the last frame is the
         first. The fastest is once a second and nothing blinks, far from the three flashes a
         second that can trigger a seizure. */
      #sign.info { animation: nod 4s ease-in-out infinite; }
      #sign.change { animation: turn 4s ease-in-out infinite; }
      #sign.urgent { animation: beat 1s ease-in-out infinite; }
      .character img { transform-origin: 50% 100%; animation: sway 2s ease-in-out infinite; }
      #crab img { animation: hop 1s ease-in-out infinite; }
      @keyframes nod { 50% { transform: translateY(-10px); } }
      @keyframes turn { 25%, 50% { transform: rotate(180deg); } 75%, 100% { transform: rotate(360deg); } }
      @keyframes beat { 50% { transform: scale(1.08); } }
      @keyframes sway { 25% { transform: rotate(-3deg); } 75% { transform: rotate(3deg); } }
      @keyframes hop { 50% { transform: translateY(-8%); } }`;
}

function composeNotice(input: TemplateInput): string {
  const { format, fields, brand } = input;
  const layout = noticeLayout(format, fields);
  const name = levelOf(fields);
  const level = LEVELS[name];
  const target = qrTarget(fields);
  const facts = layout.facts.map(
    (fact) =>
      `<div id="${fact.name}" class="fact" style="${at(fact)};font-size:${px(fact.size)}"><svg viewBox="0 0 24 24" aria-hidden="true">${FACT_ICONS[fact.name]}</svg><span>${escapeHtml(fields[fact.name] ?? "")}</span></div>`,
  );
  const stage = `
      ${galleries(brand, layout.canvas)}
      ${streetlight(brand, layout)}
      <div id="panel" style="${at(layout.panel)}">${name === "urgent" ? '<div id="tape"></div>' : ""}</div>
      ${tail(layout, level)}
      ${header(brand, undefined, { lockup: layout.lockup, tag: editionTag(undefined, layout.lockup, 0) })}
      <div id="sign" class="${name}" style="${at(layout.sign)}"><svg viewBox="0 0 100 100" aria-hidden="true">${level.sign}</svg></div>
      ${text("label", fields.label, layout.label)}
      ${text("headline", fields.headline, layout.headline)}
      ${text("detail", fields.detail, layout.detail)}
      ${facts.join("")}
      ${addressCard(fields, layout.pill, { labelSize: legible(LABEL_CARD_SIZE, layout.scale) })}
      ${target ? qrCard(target, layout.qr) : ""}
      ${character(brand, level.character.name, layout.character)}`;
  return page(input, layout, { duration: DURATION, css: styles(level), stage });
}
