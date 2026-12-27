import type { CampaignFormat } from "@hackos/shared/campaign-render";
import {
  ADDRESS_CSS,
  addressCard,
  at,
  type Box,
  EDITION_CSS,
  editionTag,
  header,
  huggedCard,
  img,
  LEAST_SCALE,
  LOCKUP,
  legible,
  need,
  POSTER,
  px,
} from "../blocks/poster.js";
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
} from "../blocks/scene.js";
import { fitSize } from "../blocks/text-fit.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

const DURATION = 10;
/** The last page is up, its words are in and the gulls hold still. */
const STILL_AT = 5;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.9, 0.4)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/**
 * #1420: how much is left until something, on a tear-off calendar that two gulls bring over
 * the sea beside the lighthouse. Two higher numbers are torn off before the page with the
 * real one; then the gulls take the calendar away, so the MP4 loops.
 *
 * The number comes with the request. Reading the clock here would make the same request
 * give a different file every day.
 */
export const countdownTemplate: CampaignTemplate = {
  id: "countdown",
  version: 2,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  requiredFields: ["number", "after"],
  optionalFields: ["before", "date", "place", "edition", "infoLabel", "cta"],
  fieldMaxLength: {
    before: 16,
    after: 16,
    date: 28,
    place: 36,
    edition: 14,
    infoLabel: 24,
    cta: 24,
  },
  fieldRules: {
    number: { pattern: /^[1-9]\d{0,2}$/, hint: "a whole number from 1 to 999" },
  },
  compose: composeCountdown,
};

const WORD_LINE = 1.1;
const DATE_LINE = 1.08;
const PLACE_LINE = 1.2;
const NUMBER_LINE = 1;
/** Arvo's digits are 0.74 of the size tall, so a line of 1 leaves air above and below them. */
const NUMBER_MAX = 760;
const INFO_LABEL = 30;
const GAP = 28;
const LIGHTHOUSE_RATIO = 253.25 / 383.43;
/** The tower ends here; the rest of the drawing is the rock going down to the sea. */
const TOWER_RIGHT = 0.46;
/** The holes the strings go through: their center from the calendar's sides, and their size. */
const HOLE = { inset: 64, size: 28 };
/** The gull's beak in its box, where the string hangs from. */
const BEAK = { x: 0.1, y: 0.46 };
const SEA = { back: "#8fc7ec", middle: "#6aaedd", front: "#2d3389" } as const;

export interface Pad {
  box: Box;
  /** The navy strip on top, with the words before the number. */
  strip: number;
  before: Fitted;
  number: { size: number; top: number; height: number };
  after: Fitted;
}

export interface When {
  box: Box;
  date: Fitted;
  place: Fitted;
}

export interface CountdownLayout extends Canvas {
  arrangement: "wide" | "stack";
  lockup: Box;
  tag: Box & { size: number };
  pad: Pad;
  gulls: [Box, Box];
  when: When;
  pill: Box;
  lighthouse: Box;
}

/** The numbers on the calendar's pages, from the first torn off to the one that stays. */
export const pagesOf = (number: string): string[] =>
  [2, 1, 0].map((more) => String(Number(number) + more));

function padIn(box: Box, fields: Record<string, string>): Pad {
  const width = box.width - 96;
  const strip = fields.before ? clamp(box.height * 0.2, 110, 190) : 76;
  const before = fitText("arvoBold", (fields.before ?? "").toUpperCase(), {
    max: 116,
    width: box.width - 2 * (HOLE.inset + HOLE.size),
    height: strip - 22,
    line: WORD_LINE,
    lines: 1,
  });
  const after = fitText("arvoBold", (fields.after ?? "").toUpperCase(), {
    max: 128,
    width,
    height: clamp(box.height * 0.18, 90, 190),
    line: WORD_LINE,
    lines: 1,
  });
  const top = strip + 8;
  const height = box.height - top - after.height - 34;
  const sizes = pagesOf(fields.number ?? "").map((page) =>
    fitSize("arvoBold", page, { max: Math.min(NUMBER_MAX, height * 1.25), room: width }),
  );
  return { box, strip, before, number: { size: Math.min(...sizes), top, height }, after };
}

const gullWidth = (padWidth: number) => clamp(padWidth * 0.3, 200, 270);

/** Two gulls over the calendar's corners, looking outwards. */
function gullsOver(pad: Box): [Box, Box] {
  const width = gullWidth(pad.width);
  const height = gullHeight(width);
  const top = pad.top - height - 4;
  const left = pad.left + HOLE.inset - width * BEAK.x;
  return [
    { left, top, width, height },
    { left: 2 * pad.left + pad.width - left - width, top, width, height },
  ];
}

/** The tower beside everything, its rock running into the sea and out of the piece. */
function lighthouseAt(right: number, top: number, bottom: number, tallest: number): Box {
  const height = Math.min(bottom - top, tallest);
  const width = height * LIGHTHOUSE_RATIO;
  return { left: right - width * TOWER_RIGHT, top: bottom - height, width, height };
}

/** The heights the date and place, the address and the gap between them take when given. */
const WORDS = {
  wide: { date: 190, place: 60, pill: 130, gap: 26 },
  stack: { date: 150, place: 56, pill: 118, gap: 26 },
} as const;

function heightsOf(fields: Record<string, string>, arrangement: "wide" | "stack") {
  const { date, place, pill, gap } = WORDS[arrangement];
  const when = (fields.date ? date : 0) + (fields.place ? place : 0);
  const address = fields.cta || fields.infoLabel ? pill : 0;
  return { when, address, all: when + address + (when > 0 && address > 0 ? gap : 0) };
}

/** The date and the place over the address card, all of it ending at `bottom`. */
function wordsIn(
  fields: Record<string, string>,
  { left, width, bottom }: { left: number; width: number; bottom: number },
  arrangement: "wide" | "stack",
  labelSize: number,
) {
  const { when, address, all } = heightsOf(fields, arrangement);
  const box = { left, top: bottom - all, width, height: when };
  const placeHeight = fields.place ? WORDS[arrangement].place : 0;
  const date = fitText("arvoBold", fields.date ?? "", {
    max: 116,
    width,
    height: when - placeHeight,
    line: DATE_LINE,
    lines: 2,
  });
  const place = fitText("interRegular", fields.place ?? "", {
    max: 44,
    width,
    height: placeHeight,
    line: PLACE_LINE,
    lines: 1,
  });
  const pill = { left, top: bottom - address, width: address > 0 ? width : 0, height: address };
  return { when: { box, date, place }, pill: huggedCard(fields, pill, labelSize) };
}

/** Where the calendar starts when wide, under its gulls; the lockup lines up with it. */
const PAD_TOP = 250;

/** The calendar on the left, as in reading order; the words in a column; then the tower. */
function wideBlocks(fields: Record<string, string>, { safe, canvas, scale }: Canvas) {
  const right = safe.left + safe.width;
  const lighthouse = lighthouseAt(right, safe.top + 60, canvas.height, 1000);
  const column = 680;
  const left = lighthouse.left - 44 - column;
  const lockup = { left, top: safe.top + PAD_TOP, ...LOCKUP };
  const tag = editionTag(
    fields.edition,
    { ...lockup, left: left - LOCKUP.width - 32, top: lockup.top + LOCKUP.height - 20 },
    left + column,
  );
  const padBox = {
    left: safe.left,
    top: safe.top + PAD_TOP,
    width: left - 56 - safe.left,
    height: safe.height - PAD_TOP,
  };
  return {
    lockup,
    tag,
    pad: padIn(padBox, fields),
    ...wordsIn(
      fields,
      { left, width: column, bottom: safe.top + safe.height },
      "wide",
      legible(INFO_LABEL, scale),
    ),
    lighthouse,
  };
}

/** The calendar over the words, with the tower along the right side. */
function stackBlocks(fields: Record<string, string>, { safe, canvas, scale }: Canvas) {
  const right = safe.left + safe.width;
  const lockup = { left: safe.left, top: safe.top, ...LOCKUP };
  const lighthouse = lighthouseAt(right, safe.top + LOCKUP.height + 70, canvas.height, 860);
  const width = lighthouse.left - 36 - safe.left;
  const bottom = safe.top + safe.height;
  const words = wordsIn(
    fields,
    { left: safe.left, width, bottom },
    "stack",
    legible(INFO_LABEL, scale),
  );
  const wordsHeight = heightsOf(fields, "stack").all;
  const padTop = safe.top + LOCKUP.height + 20 + gullHeight(gullWidth(width));
  const padBox = {
    left: safe.left,
    top: padTop,
    width,
    height: bottom - (wordsHeight > 0 ? wordsHeight + 44 : GAP) - padTop,
  };
  return {
    lockup,
    tag: editionTag(fields.edition, lockup, right),
    pad: padIn(padBox, fields),
    ...words,
    lighthouse,
  };
}

function scaleOf(format: CampaignFormat, wide: boolean) {
  const { width, height } = safeSize(format);
  return wide
    ? Math.max(LEAST_SCALE, Math.min(width / 1796, height / 978))
    : Math.min(width / 1080, height / 1300);
}

export function countdownLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
): CountdownLayout {
  const wide = format.width / format.height > 1.5;
  const canvas = canvasAt(format, scaleOf(format, wide));
  const blocks = wide ? wideBlocks(fields, canvas) : stackBlocks(fields, canvas);
  return {
    ...canvas,
    arrangement: wide ? "wide" : "stack",
    ...blocks,
    gulls: gullsOver(blocks.pad.box),
  };
}

const n = (value: number) => Math.round(value * 10) / 10;

/** A strip of sea: a row of equal waves across the piece, filled down to its bottom. */
function wave(canvas: Canvas["canvas"], top: number, shift: number, color: string): string {
  const length = 120;
  const count = Math.ceil(canvas.width / length) + 2;
  const crests = Array.from(
    { length: count },
    () => `q${length / 4} -22 ${length / 2} 0t${length / 2} 0`,
  );
  return `<path fill="${color}" d="M${-shift} ${n(top)}${crests.join("")}V${n(canvas.height)}H${-shift}Z"/>`;
}

function sea({ canvas }: Canvas): string {
  const { width, height } = canvas;
  return `<svg id="sea" viewBox="0 0 ${n(width)} ${n(height)}">${wave(canvas, height - 84, 0, SEA.back)}${wave(canvas, height - 54, 60, SEA.middle)}${wave(canvas, height - 24, 20, SEA.front)}</svg>`;
}

/** The drawing's rock is cut straight on the left; this slope takes it down to the water. */
function shore({ canvas, lighthouse }: CountdownLayout): string {
  const x = lighthouse.left + 3;
  const top = lighthouse.top + lighthouse.height * 0.8335;
  return `<svg id="shore" viewBox="0 0 ${n(canvas.width)} ${n(canvas.height)}"><path fill="${SEA.front}" d="M${n(x)} ${n(top)}C${n(x - 34)} ${n(top + 4)} ${n(x - 34)} ${n(top + 60)} ${n(x - 90)} ${n(canvas.height)}H${n(x)}Z"/></svg>`;
}

function clouds({ brand }: TemplateInput, { canvas }: Canvas): string {
  const cloud = need(brand.library.illustrations, "cloud", brand.library);
  const place = (x: number, y: number, width: number, id: string) =>
    img(
      brand,
      cloud,
      {
        left: canvas.width * x,
        top: canvas.height * y,
        width,
        height: (width * cloud.height) / cloud.width,
      },
      id,
    );
  return `${place(-0.06, 0.34, 380, "cloud-0")}${place(0.84, 0.05, 340, "cloud-1")}`;
}

const whenBlock = ({ box, date, place }: When): string =>
  box.height > 0
    ? `<div id="when" style="${at(box)}">${textBlock("date", date)}${textBlock("place", place)}</div>`
    : "";

const numberOn = (page: string, { size, top, height }: Pad["number"]) =>
  `<div class="number" style="top:${px(top)};height:${px(height)};font-size:${px(size)}">${page}</div>`;

/** The calendar with its three pages, the strings and the gulls, all of it one moving group. */
function calendar(input: TemplateInput, { pad, gulls, canvas }: CountdownLayout): string {
  const { box, strip, before, number, after } = pad;
  const [first, second, last] = pagesOf(input.fields.number ?? "");
  const sheet = (id: string, page: string | undefined, rest = "") =>
    `<div id="${id}" class="sheet">${numberOn(page ?? "", number)}${rest}</div>`;
  const beak = gulls[0].left + gulls[0].width * BEAK.x;
  const mirrored = 2 * box.left + box.width - beak;
  const beakTop = n(gulls[0].top + gulls[0].height * BEAK.y);
  const strings = [beak, mirrored]
    .map((x) => `<path d="M${n(x)} ${beakTop}V${n(box.top + 34)}"/>`)
    .join("");
  const holes = [beak, mirrored]
    .map((x) => `<i style="left:${px(x - box.left - HOLE.size / 2)}"></i>`)
    .join("");
  const seconds = DURATION;
  return `<div id="carried"><div id="bob">
        <div id="pad" style="${at(box)}">
          ${sheet("page-stays", last, `<div id="after-place">${textBlock("after", after)}</div>`)}
          ${sheet("page-second", second)}
          ${sheet("page-first", first)}
          <div id="strip" style="height:${px(strip)}">${textBlock("before", before)}${holes}</div>
        </div>
        <svg id="strings" viewBox="0 0 ${n(canvas.width)} ${n(canvas.height)}">${strings}</svg>
        ${flyingGull(input.brand, "gull-left", gulls[0], { seconds })}
        ${flyingGull(input.brand, "gull-right", gulls[1], { seconds, mirrored: true })}
      </div></div>`;
}

function styles({ pad, canvas }: CountdownLayout): string {
  const c = POSTER;
  const away = px(-(pad.box.top + pad.box.height + 60));
  return `[id^="cloud-"] { opacity: 0.75; }
      #sea, #shore { left: 0; top: 0; width: ${px(canvas.width)}; height: ${px(canvas.height)}; }
      ${EDITION_CSS}
      ${ADDRESS_CSS}
      #when { display: flex; flex-direction: column; justify-content: flex-end; }
      #date { font-family: Arvo, serif; font-weight: 700; line-height: ${DATE_LINE}; text-wrap: balance; }
      #place { line-height: ${PLACE_LINE}; }
      #carried, #bob { left: 0; top: 0; width: 100%; height: 100%; }
      #bob, #pad, #strings { position: absolute; }
      #strings { left: 0; top: 0; width: 100%; height: 100%; fill: none; stroke: ${c.ink}; stroke-width: 5; stroke-linecap: round; }
      .sheet { position: absolute; inset: 0; background: ${c.cream}; border: 4px solid ${c.ink}; border-radius: 40px; }
      #page-stays { box-shadow: 0 10px 0 -4px ${c.cream}, 0 10px 0 0 ${c.ink}, 0 20px 0 -8px ${c.cream}, 0 20px 0 -4px ${c.ink}; }
      .number { position: absolute; left: 0; right: 0; display: flex; align-items: center; justify-content: center;
        font-family: Arvo, serif; font-weight: 700; line-height: ${NUMBER_LINE}; color: ${c.red}; }
      #after-place { position: absolute; left: 0; right: 0; bottom: 26px; display: flex; justify-content: center; text-align: center; }
      #before, #after { font-family: Arvo, serif; font-weight: 700; line-height: ${WORD_LINE}; text-align: center; }
      #strip { position: absolute; left: 0; right: 0; top: 0; display: flex; align-items: center; justify-content: center;
        background: ${c.ink}; color: ${c.cream}; border-radius: 40px 40px 0 0; }
      #strip i { position: absolute; top: 20px; width: ${px(HOLE.size)}; height: ${px(HOLE.size)}; border-radius: 50%; background: ${c.sky}; }
      /* Motion: only the calendar moves, so the date and the link are always on screen. It comes
         in, two pages are torn off, the words come with the page that stays, and from 9.2 s
         the gulls take it away, which leaves the frame it began with. */
      #carried { animation: bring 1200ms ${EASE_OUT} 200ms both, take 700ms ${EASE_IN} 9.2s forwards; }
      #bob { animation: bob 2s ease-in-out 1s 4; }
      #page-first { transform-origin: 0 20%; animation: tear 600ms ${EASE_IN} 1.7s forwards; }
      #page-second { transform-origin: 0 20%; animation: tear 600ms ${EASE_IN} 2.4s forwards; }
      #page-stays .number { animation: land 500ms ${POP} 2.8s both; }
      #before, #after { animation: say 400ms ${EASE_OUT} 2.9s both; }
      @keyframes bring { from { transform: translateY(${away}); } to { transform: none; } }
      @keyframes take { to { transform: translateY(${away}); } }
      @keyframes bob { 50% { transform: translateY(8px); } }
      @keyframes tear { 60% { opacity: 1; } to { opacity: 0; transform: translate(-12%, 45%) rotate(24deg); } }
      @keyframes land { from { transform: scale(0.8); } to { transform: none; } }
      @keyframes say { from { opacity: 0; } to { opacity: 1; } }`;
}

function composeCountdown(input: TemplateInput): string {
  const { format, fields, brand } = input;
  const layout = countdownLayout(format, fields);
  const stage = `${clouds(input, layout)}
      ${shore(layout)}
      ${figure(brand, "illustrations", "lighthouse", layout.lighthouse)}
      ${sea(layout)}
      ${calendar(input, layout)}
      ${header(brand, fields.edition, layout)}
      ${whenBlock(layout.when)}
      ${addressCard(fields, layout.pill, { labelSize: legible(INFO_LABEL, layout.scale) })}`;
  return sceneDocument(input, layout, {
    seconds: DURATION,
    sky: "linear-gradient(180deg, #a3d5ff 0%, #a3d5ff 35%, #fafbfb 92%)",
    css: styles(layout),
    stage,
  });
}
