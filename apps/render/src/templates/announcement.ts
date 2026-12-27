import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { qrSvg, qrTarget } from "../blocks/qr.js";
import { fitLines, fitSize, textWidth, wrappedLines } from "../blocks/text-fit.js";
import type { BrandAsset, BrandLibrary, BrandStage } from "../brand/library.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
/** Every entrance has settled by then and the exit has not started. */
const STILL_AT = 4;
const EXIT_AT = 7.2;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/**
 * #1420: the registration announcement, a copy of the 2027 registration poster published
 * by @gpul_ (`cartel-registro-16x9`): the lockup with its edition tag, the headline in a
 * speech bubble, the facts with icons, the QR code with the shrimp, Emilia on the red
 * streetlight, the web address with its stamp, the organizer and partner row and the MLH
 * badge. The QR code is generated from the `qr` field, or the web address when there is none.
 * The same piece covers every registration state (waitlist, open, acceptances, last
 * places) because only the words change, and every word comes from the request.
 *
 * The 16:9 formats keep the poster's geometry; the others stack the same blocks at the same
 * sizes. Text and cast leave before the end, so screens can loop the MP4.
 */
export const announcementTemplate: CampaignTemplate = {
  id: "announcement",
  version: 3,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  requiredFields: ["headline"],
  optionalFields: [
    "edition",
    "lead",
    "place",
    "dates",
    "people",
    "duration",
    "infoLabel",
    "cta",
    "qr",
    "stamp",
    "organizer",
    "partners",
  ],
  fieldMaxLength: {
    headline: 40,
    edition: 20,
    lead: 120,
    place: 36,
    dates: 28,
    people: 20,
    duration: 20,
    infoLabel: 24,
    cta: 24,
    // A link: longer ones still encode, but get too dense to scan from across a room.
    qr: 120,
    stamp: 24,
    organizer: 16,
    partners: 16,
  },
  compose: composeAnnouncement,
};

/** The poster's own colors, read from the published SVG. */
export const POSTER = {
  ink: "#141244",
  cream: "#fafbfb",
  sky: "#a8d3f1",
  skyTop: "#d9edfb",
  red: "#bf2100",
} as const;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where every block goes, in design units: the poster is drawn on a `canvas` wide canvas
 * and scaled to the format. Boxes are in those units.
 */
export interface PosterLayout {
  arrangement: "poster" | "stack";
  canvas: { width: number; height: number };
  scale: number;
  /** The format's safe zone, in design units. */
  safe: Box;
  lockup: Box;
  /** The edition tag beside the lockup; no wider than its text. */
  tag: Box & { size: number };
  frame: Box;
  bubble: Box;
  headline: { size: number; lines: number; room: number };
  /** From the bubble's right end to its tail, which points at whoever is speaking. */
  tailInset: number;
  lead: Box & { size: number; line: number };
  /** `row` is the height each one takes, its gap included. */
  facts: Box & { columns: 1 | 2; size: number; row: number };
  qr: Box;
  shrimp: Box;
  pill: Box;
  stamp: { x: number; y: number; r: number };
  footer: Box;
  streetlight: Box;
  emilia: Box;
  badge: Box;
}

const NOWHERE: Box = { left: 0, top: 0, width: 0, height: 0 };

/** Sizes of the poster's blocks, in the units of its 1920 × 1080 artboard. */
const LOCKUP = { width: 618, height: 132 };
const TAG_GAP = 32;
const HEADLINE_SIZE = 90;
const HEADLINE_LINE = 1.07;
const BUBBLE_PAD = 46;
const LEAD_SIZE = 30;
const LEAD_LINE = 41;
const FACT_SIZE = 32;
const FACT_ROW = 62;
const FACT_COLUMN = 555;
const QR_CARD = { width: 516, height: 507 };
const PILL = { width: 470, height: 107 };
const STAMP_R = 70;
const FOOTER_HEIGHT = 125;
const STREETLIGHT = { width: 579, height: 609 };
/** Emilia is 40 % as tall as the streetlight and stands on its top. */
const EMILIA_ON_LIGHT = 245 / 609;
/** The top of the streetlight in its drawing, as fractions of its size. */
const LIGHT_TOP = { x: 0.49, y: 0.027 };
const EMILIA_RATIO = 559 / 1331;
const SHRIMP = { width: 210, height: 117 };
const BADGE_WIDTH = 100;
const BADGE_RATIO = 688 / 392.79;

/** A fact's icon and the gap after it. */
const FACT_ICON = 54;

/** The edition tag: its notched ends, its text and the space between the letters. */
const TAG = { height: 56, padding: 84, size: 34, letterSpacing: 0.01 };
/** The address card's padding, and what it keeps clear before the stamp's edge. */
const PILL_PADDING = 28;

/** Where the tail's tip is in its drawing. */
const TAIL_TIP = 95;
const STAMP_GAP = 8;
const CTA_SIZE = 38;
const INFO_SIZE = 21;
const LABEL_SIZE = 19;

/** As on the poster: the bubble and the 16:9 lead hold two lines. */
const TWO_LINES = 2;

/** The headline's size: the poster's, shrunk until it takes two lines and no word is cut. */
export const headlineSize = (headline: string, lineWidth: number): number =>
  fitLines("arvoBold", headline.toUpperCase(), {
    max: HEADLINE_SIZE,
    room: lineWidth,
    lines: TWO_LINES,
  });

/** The edition tag, shrunk to end before `right`. */
function editionTag(edition: string | undefined, lockup: Box, right: number) {
  const left = lockup.left + lockup.width + TAG_GAP;
  const text = (edition ?? "").toUpperCase();
  const { letterSpacing } = TAG;
  const size = fitSize("interBold", text, {
    max: TAG.size,
    room: right - left - TAG.padding,
    letterSpacing,
  });
  const width = edition ? TAG.padding + size * textWidth("interBold", text, letterSpacing) : 0;
  return { left, top: lockup.top + 38, width, height: TAG.height, size };
}

/** The headline's line width inside a bubble: the bubble less its sparkles. */
const headlineWidth = (bubbleWidth: number) => bubbleWidth - 260;

const headlineLines = (headline: string, size: number, room: number) =>
  wrappedLines("arvoBold", headline.toUpperCase(), { size, room });

/** The poster's lead takes two lines: its size, less for a longer text. */
const posterLeadSize = (lead: string, room: number) =>
  fitLines("interRegular", lead, { max: LEAD_SIZE, room, lines: TWO_LINES });

/** A lead that wraps freely shrinks only when a single word is wider than its line. */
const wrappedLeadSize = (lead: string, max: number, room: number) =>
  fitLines("interRegular", lead, { max, room, lines: Number.POSITIVE_INFINITY });

/** The facts' size: the poster's, shrunk until the longest one fits its column. */
export function factSize(fields: Record<string, string>, columns: 1 | 2, width: number): number {
  const given = FACTS.flatMap((name) => fields[name] || []);
  const sizes = given.map((value, index) => {
    const first = index % columns === 0;
    const column = columns === 1 ? width : first ? FACT_COLUMN - 20 : width - FACT_COLUMN;
    return fitSize("arvoBold", value, { max: FACT_SIZE, room: column - FACT_ICON });
  });
  return Math.min(FACT_SIZE, ...sizes);
}

/** Emilia on the top of a streetlight. */
function onLight(light: Box): Box {
  const height = light.height * EMILIA_ON_LIGHT;
  const width = height * EMILIA_RATIO;
  return {
    left: light.left + light.width * LIGHT_TOP.x - width / 2,
    top: light.top + light.height * LIGHT_TOP.y - height,
    width,
    height,
  };
}

function lightAt(center: number, top: number, height: number): Box {
  const width = (height * STREETLIGHT.width) / STREETLIGHT.height;
  return { left: center - width * LIGHT_TOP.x, top, width, height };
}

/** The inset that ends the tail's tip over `x`. */
const tailTo = (bubble: Box, x: number) => bubble.left + bubble.width + TAIL_TIP - x;

/** The 16:9 poster, as published. */
function posterBlocks(fields: Record<string, string>) {
  const size = headlineSize(fields.headline ?? "", headlineWidth(1040));
  const lines = headlineLines(fields.headline ?? "", size, headlineWidth(1040));
  const lockup = { left: 140, top: 44, ...LOCKUP };
  return {
    lockup,
    // It ends before the shrimp on the QR card.
    tag: editionTag(fields.edition, lockup, 1300),
    frame: { left: 82, top: 112, width: 1146, height: 685 },
    bubble: { left: 110, top: 200, width: 1040, height: 280 },
    headline: { size, lines, room: headlineWidth(1040) },
    tailInset: 115,
    lead: {
      left: 140,
      top: 530,
      width: 800,
      height: 82,
      size: posterLeadSize(fields.lead ?? "", 800),
      line: LEAD_LINE,
    },
    facts: {
      left: 140,
      top: 644,
      width: 900,
      height: 124,
      columns: 2 as const,
      size: factSize(fields, 2, 900),
      row: FACT_ROW,
    },
    qr: { left: 1322, top: 211, ...QR_CARD },
    shrimp: { left: 1320, top: 118, ...SHRIMP },
    pill: { left: 1320, top: 749, ...PILL },
    stamp: { x: 1808, y: 804, r: STAMP_R },
    footer: { left: 82, top: 897, width: 1146, height: FOOTER_HEIGHT },
    streetlight: { left: 858, top: 753, ...STREETLIGHT },
    emilia: onLight({ left: 858, top: 753, ...STREETLIGHT }),
    badge: { left: 1771, top: 0, width: BADGE_WIDTH, height: BADGE_WIDTH * BADGE_RATIO },
  };
}

/** The 16:9 poster's blocks fill x 82–1878 and y 44–1022 of its artboard. */
const POSTER_CONTENT = { left: 82, top: 44, right: 1878, bottom: 1022 };

/**
 * The other formats stack the same blocks: lockup, framed text, then the QR code, address
 * and Emilia on the streetlight, and the organizer row at the bottom. When `dock` is set
 * (the square, wide and short) the QR card docks on the frame's right edge beside the lead
 * and facts, as large as the height allows, with the address under it; Emilia then has the
 * whole left side under the frame.
 */
function stackBlocks(
  fields: Record<string, string>,
  safe: Box,
  canvasHeight: number,
  dock: boolean,
) {
  const left = safe.left;
  const right = safe.left + safe.width;
  const bottom = safe.top + safe.height;
  const frameWidth = right - left;
  const inner = frameWidth - 116;
  const badge = {
    left: right - BADGE_WIDTH,
    top: 0,
    width: BADGE_WIDTH,
    height: BADGE_WIDTH * BADGE_RATIO,
  };
  // The badge hangs from the top edge; the lockup row moves under it when they would meet.
  const tagEnd = editionTag(fields.edition, { left: left + 58, top: 0, ...LOCKUP }, right);
  const clear = tagEnd.left + tagEnd.width < badge.left - 12 || safe.top >= badge.height + 12;
  const lockup = { left: left + 58, top: clear ? safe.top : badge.height + 12, ...LOCKUP };
  const tag = editionTag(fields.edition, lockup, right);
  const bubbleWidth = frameWidth - 56;
  const size = headlineSize(fields.headline ?? "", headlineWidth(bubbleWidth));
  const lines = headlineLines(fields.headline ?? "", size, headlineWidth(bubbleWidth));
  const bubble = {
    left: left + 28,
    top: lockup.top + LOCKUP.height + 24,
    width: bubbleWidth,
    height: lines * size * HEADLINE_LINE + 2 * BUBBLE_PAD,
  };
  const footer = { left, top: bottom - FOOTER_HEIGHT, width: frameWidth, height: FOOTER_HEIGHT };
  // Docked, the card's top leaves the shrimp room under the bubble and its bottom leaves the
  // address room above the organizer card.
  const dockedTop = bubble.top + bubble.height + 95;
  const dockedHeight = Math.min(QR_CARD.height, footer.top - 40 - PILL.height - 20 - dockedTop);
  const dockedSide = (dockedHeight * QR_CARD.width) / QR_CARD.height;
  const dockedQr = {
    left: right - dockedSide,
    top: dockedTop,
    width: dockedSide,
    height: dockedHeight,
  };
  const columnWidth = dock ? dockedQr.left - 40 - (left + 58) : inner;
  const leadSize = wrappedLeadSize(fields.lead ?? "", LEAD_SIZE, columnWidth);
  const leadLines = fields.lead
    ? wrappedLines("interRegular", fields.lead, { size: leadSize, room: columnWidth })
    : 0;
  const lead = {
    left: left + 58,
    top: bubble.top + bubble.height + 50,
    width: columnWidth,
    height: leadLines * LEAD_LINE,
    size: leadSize,
    line: LEAD_LINE,
  };
  const factCount = FACTS.filter((name) => fields[name]).length;
  const columns: 1 | 2 = columnWidth >= FACT_COLUMN + 330 ? 2 : 1;
  const rows = Math.ceil(factCount / columns);
  const facts = {
    left: left + 58,
    top: lead.top + lead.height + (leadLines > 0 ? 34 : 0),
    width: columnWidth,
    height: rows * FACT_ROW,
    columns,
    size: factSize(fields, columns, columnWidth),
    row: FACT_ROW,
  };
  const frame = {
    left,
    top: lockup.top + 68,
    width: frameWidth,
    height: facts.top + facts.height + 30 - (lockup.top + 68),
  };
  const zoneTop = frame.top + frame.height + 40;
  const zoneBottom = footer.top - 40;
  const zone = zoneBottom - zoneTop;
  // Under the frame, the QR card keeps its square-ish shape and leaves room for the shrimp.
  const qrSide = dock
    ? dockedSide
    : Math.max(220, Math.min(QR_CARD.width, zone - SHRIMP.height + 24, frameWidth / 2));
  const qr = dock
    ? dockedQr
    : {
        left: right - qrSide,
        top: zoneTop + Math.max(SHRIMP.height - 24, (zone - qrSide) / 2),
        width: qrSide,
        height: (qrSide * QR_CARD.height) / QR_CARD.width,
      };
  const shrimpScale = Math.min(1, qrSide / QR_CARD.width + 0.2);
  const shrimp = {
    left: qr.left - 2,
    top: qr.top - 93 * shrimpScale,
    width: SHRIMP.width * shrimpScale,
    height: SHRIMP.height * shrimpScale,
  };
  const pill = dock
    ? { left: right - PILL.width - 90, top: qr.top + qr.height + 20, ...PILL }
    : { left, top: zoneTop, ...PILL };
  const stamp = { x: pill.left + 488, y: pill.top + 55, r: STAMP_R };
  if (dock) {
    // Emilia is over the frame's bottom edge, as large as in the poster, and under the words that
    // reach her: with few facts the frame is short and she would stand on them.
    const atFrame = lightAt(qr.left - 118, frame.top + frame.height + 14, 560);
    const reach = onLight(atFrame).left - 12 - facts.left - FACT_ICON;
    const wide = FACTS.filter((name) => fields[name]).findLastIndex(
      (name) => textWidth("arvoBold", fields[name] ?? "") * facts.size > reach,
    );
    const words = wide < 0 ? lead.top + lead.height : facts.top + (wide + 1) * FACT_ROW;
    const lower = Math.max(0, words + 10 - onLight(atFrame).top);
    const streetlight = { ...atFrame, top: atFrame.top + lower };
    return {
      lockup,
      tag,
      frame,
      bubble,
      headline: { size, lines, room: headlineWidth(bubbleWidth) },
      tailInset: tailTo(bubble, qr.left + 190),
      lead,
      facts,
      qr,
      shrimp,
      pill,
      stamp,
      footer,
      streetlight,
      emilia: onLight(streetlight),
      badge,
    };
  }
  // Emilia and at least half the streetlight show between what is above and the organizer card.
  const above = pill.top + pill.height + 10;
  const room = footer.top + footer.height / 2 - above;
  const lightHeight = Math.min(
    STREETLIGHT.height,
    room / (EMILIA_ON_LIGHT + 0.5),
    ((qr.left - left - 40) * STREETLIGHT.height) / STREETLIGHT.width,
  );
  const lightWidth = (lightHeight * STREETLIGHT.width) / STREETLIGHT.height;
  const emiliaHeight = lightHeight * EMILIA_ON_LIGHT;
  const lightTop = Math.max(
    above + emiliaHeight,
    Math.min(zoneBottom - lightHeight * 0.35, canvasHeight - lightHeight),
  );
  const streetlight = { left, top: lightTop, width: lightWidth, height: lightHeight };
  return {
    lockup,
    tag,
    frame,
    bubble,
    headline: { size, lines, room: headlineWidth(bubbleWidth) },
    tailInset: tailTo(bubble, shrimp.left + 170),
    lead,
    facts,
    qr,
    shrimp,
    pill,
    stamp,
    footer,
    streetlight,
    emilia: onLight(streetlight),
    badge,
  };
}

/** What changes between the two tall shapes: a 9:16 screen has more safe height than a story. */
const TALL = {
  roomy: {
    pad: 66,
    lead: { size: 44, line: 60, gap: 74 },
    fact: { size: 50, row: 104, gap: 50 },
    frameEnd: 44,
    qr: { side: 440, gap: 92 },
    light: { beside: 640, alone: 980 },
  },
  tight: {
    pad: 50,
    lead: { size: 38, line: 52, gap: 52 },
    fact: { size: 42, row: 76, gap: 30 },
    frameEnd: 20,
    qr: { side: 380, gap: 82 },
    light: { beside: 500, alone: 760 },
  },
} as const;
const TALL_HEADLINE = { size: 118, sides: 200 };
/** One column of facts, with their icon larger than in the poster. */
const TALL_FACT_ICON = 74;

/**
 * The tall formats set the words larger, in one column. With a code, its card hangs from the
 * frame beside the last facts; without one, the shrimp goes too and Emilia has the whole
 * width under the frame.
 */
function tallBlocks(fields: Record<string, string>, safe: Box, hasQr: boolean) {
  const { left } = safe;
  const right = left + safe.width;
  const badge = {
    left: right - BADGE_WIDTH,
    top: 0,
    width: BADGE_WIDTH,
    height: BADGE_WIDTH * BADGE_RATIO,
  };
  const tagEnd = editionTag(fields.edition, { left: left + 58, top: 0, ...LOCKUP }, right);
  const clear = tagEnd.left + tagEnd.width < badge.left - 12 || safe.top >= badge.height + 12;
  const lockup = { left: left + 58, top: clear ? safe.top : badge.height + 12, ...LOCKUP };
  const roomy = safe.height > 1600;
  const sizes = roomy ? TALL.roomy : TALL.tight;
  const bubbleWidth = safe.width - 40;
  const room = bubbleWidth - TALL_HEADLINE.sides;
  const size = fitLines("arvoBold", (fields.headline ?? "").toUpperCase(), {
    max: TALL_HEADLINE.size,
    room,
    lines: TWO_LINES,
  });
  const lines = headlineLines(fields.headline ?? "", size, room);
  const bubble = {
    left: left + 20,
    top: lockup.top + LOCKUP.height + 22,
    width: bubbleWidth,
    height: lines * size * HEADLINE_LINE + 2 * sizes.pad,
  };
  const inner = safe.width - 104;
  const leadSize = wrappedLeadSize(fields.lead ?? "", sizes.lead.size, inner);
  const leadLines = fields.lead
    ? wrappedLines("interRegular", fields.lead, { size: leadSize, room: inner })
    : 0;
  const lead = {
    left: left + 52,
    top: bubble.top + bubble.height + sizes.lead.gap,
    width: inner,
    height: leadLines * sizes.lead.line,
    size: leadSize,
    line: sizes.lead.line,
  };
  const { side } = sizes.qr;
  // Only the first fact is over the card, so only it can take the whole width.
  const beside = hasQr ? safe.width - 82 - side : inner;
  const given = FACTS.filter((name) => fields[name]);
  const factSizes = given.map((name, index) =>
    fitSize("arvoBold", fields[name] ?? "", {
      max: sizes.fact.size,
      room: (index === 0 ? inner : beside) - TALL_FACT_ICON,
    }),
  );
  const facts = {
    left: left + 52,
    top: lead.top + lead.height + (leadLines > 0 ? sizes.fact.gap : 0),
    width: beside,
    height: given.length * sizes.fact.row,
    columns: 1 as const,
    size: Math.min(sizes.fact.size, ...factSizes),
    row: sizes.fact.row,
  };
  const frameTop = lockup.top + 68;
  const under = facts.top + facts.height + sizes.frameEnd;
  const footer = {
    left,
    top: safe.top + safe.height - FOOTER_HEIGHT,
    width: safe.width,
    height: FOOTER_HEIGHT,
  };
  const words = {
    lockup,
    tag: editionTag(fields.edition, lockup, right),
    frame: { left, top: frameTop, width: safe.width, height: under - frameTop },
    bubble,
    headline: { size, lines, room },
    lead,
    facts,
    footer,
    badge,
  };
  if (!hasQr) {
    const pill = { left, top: footer.top - 34 - PILL.height, ...PILL };
    const streetlight = lightAt(
      right - (roomy ? 230 : 190),
      roomy ? Math.min(pill.top - 70, under + 130) : under + 40,
      sizes.light.alone,
    );
    const emilia = onLight(streetlight);
    return {
      ...words,
      qr: NOWHERE,
      shrimp: NOWHERE,
      pill,
      stamp: { x: pill.left + 488, y: pill.top + 55, r: STAMP_R },
      streetlight,
      emilia,
      tailInset: tailTo(bubble, emilia.left + emilia.width / 2),
    };
  }
  const qr = {
    left: right - side,
    top: facts.top + sizes.fact.row + sizes.qr.gap,
    width: side,
    height: (side * QR_CARD.height) / QR_CARD.width,
  };
  const shrimp = { left: qr.left + 6, top: qr.top - 93, ...SHRIMP };
  const qrEnd = qr.top + qr.height;
  const pill = {
    left: right - PILL.width - 78,
    top: Math.max(qrEnd + 26, (qrEnd + footer.top - PILL.height) / 2),
    ...PILL,
  };
  const streetlight = lightAt(
    left + 225,
    Math.min(footer.top - 110, under + (roomy ? 270 : 214)),
    sizes.light.beside,
  );
  return {
    ...words,
    qr,
    shrimp,
    pill,
    stamp: { x: pill.left + 478, y: pill.top + 55, r: STAMP_R },
    streetlight,
    emilia: onLight(streetlight),
    tailInset: tailTo(bubble, shrimp.left + 170),
  };
}

/** Design width per stacked format: the poster's blocks fit across with the safe margins. */
function stackCanvasWidth({ width, height }: CampaignFormat): number {
  const ratio = width / height;
  if (ratio > 0.9) return 1500;
  return ratio > 0.7 ? 1320 : 1200;
}

export function posterLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
  hasQr = qrTarget(fields) !== null,
): PosterLayout {
  const { width, height, safe } = format;
  if (width / height > 1.5) {
    // The poster's blocks scale to the safe zone and center in it; the sky, the badge and
    // the streetlight's post still reach the edges.
    const room = { width: width - safe.left - safe.right, height: height - safe.top - safe.bottom };
    const content = {
      width: POSTER_CONTENT.right - POSTER_CONTENT.left,
      height: POSTER_CONTENT.bottom - POSTER_CONTENT.top,
    };
    const scale = Math.min(width / 1920, room.width / content.width, room.height / content.height);
    const canvas = { width: width / scale, height: height / scale };
    const shift = {
      x: safe.left / scale + (room.width / scale - content.width) / 2 - POSTER_CONTENT.left,
      y: safe.top / scale + (room.height / scale - content.height) / 2 - POSTER_CONTENT.top,
    };
    const blocks = posterBlocks(fields);
    const move = <T extends Box>(box: T): T => ({
      ...box,
      left: box.left + shift.x,
      top: box.top + shift.y,
    });
    return {
      arrangement: "poster",
      canvas,
      scale,
      safe: {
        left: safe.left / scale,
        top: safe.top / scale,
        width: room.width / scale,
        height: room.height / scale,
      },
      ...blocks,
      lockup: move(blocks.lockup),
      tag: move(blocks.tag),
      frame: move(blocks.frame),
      bubble: move(blocks.bubble),
      lead: move(blocks.lead),
      facts: move(blocks.facts),
      qr: move(blocks.qr),
      shrimp: move(blocks.shrimp),
      pill: move(blocks.pill),
      stamp: { ...blocks.stamp, x: blocks.stamp.x + shift.x, y: blocks.stamp.y + shift.y },
      footer: move(blocks.footer),
      streetlight: move(blocks.streetlight),
      emilia: move(blocks.emilia),
      // The badge hangs from the top edge, as on hackudc.com.
      badge: { ...blocks.badge, left: blocks.badge.left + shift.x, top: 0 },
    };
  }
  const canvasWidth = stackCanvasWidth(format);
  const scale = width / canvasWidth;
  const canvas = { width: canvasWidth, height: height / scale };
  const safeBox = {
    left: safe.left / scale,
    top: safe.top / scale,
    width: (width - safe.left - safe.right) / scale,
    height: (height - safe.top - safe.bottom) / scale,
  };
  return {
    arrangement: "stack",
    canvas,
    scale,
    safe: safeBox,
    ...(width / height < 0.7
      ? tallBlocks(fields, safeBox, hasQr)
      : stackBlocks(fields, safeBox, canvas.height, width / height > 0.9)),
  };
}

const px = (value: number) => `${Math.round(value)}px`;
const at = (box: Box) =>
  `left:${px(box.left)};top:${px(box.top)};width:${px(box.width)};height:${px(box.height)}`;

function img(brand: BrandStage, asset: BrandAsset, box: Box, id: string) {
  const placed = brand.use(asset);
  return `<img id="${id}" class="art" src="${placed.src}" style="${at(box)}" alt="" />`;
}

function need(assets: Readonly<Record<string, BrandAsset>>, name: string, library: BrandLibrary) {
  const asset = assets[name];
  if (!asset) throw new Error(`${library.id} has no ${name}`);
  return asset;
}

/** Lucide icons, as the poster uses: map, users, calendar with days and clock. */
const ICONS: Record<string, string> = {
  place:
    '<path d="M14.1 5.9 9.9 3.8a2 2 0 0 0-1.8 0L3.6 6.1A1 1 0 0 0 3 7v12.1a1 1 0 0 0 1.4.9l3.7-1.9a2 2 0 0 1 1.8 0l4.2 2.1a2 2 0 0 0 1.8 0l4.5-2.3a1 1 0 0 0 .6-.9V4.9a1 1 0 0 0-1.4-.9l-3.7 1.9a2 2 0 0 1-1.8 0z"/><path d="M15 5.8v15M9 3.2v15"/>',
  people:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
  dates:
    '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M8 2v4M16 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>',
  duration: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
};

/** Read across, as on the poster: place and people, then dates and duration. */
const FACTS = ["place", "people", "dates", "duration"] as const;

/** A closing parenthesis part is set smaller, as «(UDC)» on the poster. */
function factText(value: string): string {
  return escapeHtml(value).replace(/\(([^()]*)\)/g, "<small>($1)</small>");
}

function facts(fields: Record<string, string>, layout: PosterLayout): string {
  const items = FACTS.filter((name) => fields[name]).map(
    (name) =>
      `<li><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg><span>${factText(fields[name] ?? "")}</span></li>`,
  );
  if (items.length === 0) return "";
  return `<ul id="facts" class="in cols-${layout.facts.columns}" style="${at(layout.facts)}">${items.join("")}</ul>`;
}

const SPARKS = '<path d="M9 5 37 17M1 29h39M9 53l28-12"/>';

function bubble(fields: Record<string, string>, layout: PosterLayout): string {
  const b = layout.bubble;
  const tail = `<svg id="tail" viewBox="0 0 100 80" style="left:${px(b.left + b.width - layout.tailInset)};top:${px(b.top + b.height - 34)};width:${px(100)};height:${px(84)}"><path d="M0 2 C30 30 60 50 95 80 C80 60 70 40 60 0 Z"/></svg>`;
  const sparkTop = b.top + b.height / 2 - 29;
  return `<div id="bubble" class="pop" style="${at(b)}">
        <svg class="spark" viewBox="0 0 41 58" style="left:46px;top:${px(sparkTop - b.top)}">${SPARKS}</svg>
        <h1 style="font-size:${px(layout.headline.size)}">${escapeHtml(fields.headline ?? "")}</h1>
        <svg class="spark flip" viewBox="0 0 41 58" style="right:46px;top:${px(sparkTop - b.top)}">${SPARKS}</svg>
      </div>${tail}`;
}

function footer(input: TemplateInput, layout: PosterLayout): string {
  const { brand, fields } = input;
  const { library } = brand;
  const f = layout.footer;
  const partner = (name: string, box: Box) =>
    img(brand, need(library.partners, name, library), box, name);
  const top = f.top;
  const left = f.left;
  // The organizer's label ends before the divider and the partners' before the card's edge.
  const label = (text: string | undefined, x: number, room: number) =>
    text
      ? `<span class="label" style="left:${px(x)};top:${px(top + 10)};font-size:${px(fitSize("interSemibold", text, { max: LABEL_SIZE, room }))}">${escapeHtml(text)}</span>`
      : "";
  const organizer = label(fields.organizer, left + 61, 122);
  const partners = label(fields.partners, left + 243, 340);
  return `<div id="footer" class="card in" style="${at(f)}"></div>
      ${organizer}${partners}
      ${partner("gpul", { left: left + 61, top: top + 38, width: 75, height: 76 })}
      <div id="divider" style="left:${px(left + 193)};top:${px(top + 21)};height:${px(84)}"></div>
      ${partner("udc", { left: left + 236, top: top + 47, width: 340, height: 62 })}
      ${partner("amtega", { left: left + 622, top: top + 35, width: 352, height: 86 })}`;
}

function scene(input: TemplateInput, layout: PosterLayout): string {
  const { brand } = input;
  const { library } = brand;
  const light = layout.streetlight;
  // Where the post leaves the drawing: from there a bar of the same red reaches the edge.
  const post = {
    left: light.left + light.width * (1042 / 1525),
    top: light.top + light.height - 2,
    width: light.width * (38 / 1525),
    height: Math.max(0, layout.canvas.height - (light.top + light.height) + 2),
  };
  if (layout.arrangement === "stack") {
    // The post goes behind the organizer card and does not come out under it.
    const shown = layout.footer.top + layout.footer.height / 2 - light.top;
    return `<div id="light-clip" style="left:${px(light.left)};top:${px(light.top)};width:${px(light.width)};height:${px(shown)}">${img(brand, need(library.illustrations, "streetlight", library), { left: 0, top: 0, width: light.width, height: light.height }, "streetlight")}</div>
      <div id="emilia-wrap" style="${at(layout.emilia)}">${img(brand, need(library.characters, "emilia", library), { left: 0, top: 0, width: layout.emilia.width, height: layout.emilia.height }, "emilia")}</div>`;
  }
  return `${img(brand, need(library.illustrations, "streetlight", library), light, "streetlight")}
      <div id="post" style="${at(post)}"></div>
      <div id="emilia-wrap" style="${at(layout.emilia)}">${img(brand, need(library.characters, "emilia", library), { left: 0, top: 0, width: layout.emilia.width, height: layout.emilia.height }, "emilia")}</div>`;
}

/** A story is read on the phone that would have to scan it, so it never has a code. */
const codeOf = ({ formatId, fields }: TemplateInput) =>
  formatId === "story" ? null : qrTarget(fields);

/** The QR card with the shrimp on it; nothing when the piece has no link to encode. */
function qr({ brand }: TemplateInput, layout: PosterLayout, target: string | null): string {
  if (!target) return "";
  const card = layout.qr;
  // The card is already light, so two modules of quiet zone plus its margin scan well.
  const inset = (card.width * 16) / QR_CARD.width;
  const side = Math.min(card.width, card.height) - 2 * inset;
  const code = qrSvg(target, { color: POSTER.ink, quietZone: 2, shape: "rounded" });
  return `<div id="qr" class="card rise" style="${at(card)}"></div>
      <div id="qr-code" class="rise" style="${at({ left: card.left + (card.width - side) / 2, top: card.top + (card.height - side) / 2, width: side, height: side })}">${code}</div>
      ${img(brand, need(brand.library.characters, "shrimp", brand.library), layout.shrimp, "shrimp")}`;
}

/** The address card and its stamp; each shows whenever it has text of its own. */
function address(fields: Record<string, string>, layout: PosterLayout): string {
  return `${pill(fields, layout)}${stamp(fields.stamp, layout)}`;
}

/** The web address under its small label, or the label alone in the address's place. */
function pill(fields: Record<string, string>, layout: PosterLayout): string {
  const main = fields.cta ?? fields.infoLabel;
  if (!main) return "";
  const { width } = layout.pill;
  const stampLeft = layout.stamp.x - layout.stamp.r - layout.pill.left;
  const room = fields.stamp ? stampLeft - STAMP_GAP - PILL_PADDING : width - 2 * PILL_PADDING;
  const size = fitSize("interBold", main, { max: CTA_SIZE, room });
  const label = fields.cta ? fields.infoLabel : undefined;
  const labelSize = fitSize("interRegular", label ?? "", { max: INFO_SIZE, room });
  const labelSpan = label
    ? `<span id="info-label" style="font-size:${px(labelSize)}">${escapeHtml(label)}</span>`
    : "";
  return `<div id="pill" class="slide" style="${at(layout.pill)}">${labelSpan}<span id="cta" style="font-size:${px(size)}">${escapeHtml(main)}</span></div>`;
}

/** Inside the stamp's ring, with a little air. */
const STAMP_INNER = STAMP_R - 8;
const STAMP_LARGE = 31;
const STAMP_SMALL = 19;
const STAMP_SPACING = 0.04;

export interface StampText {
  small: { text: string; size: number } | null;
  large: { rows: string[]; size: number };
}

/** The widest a row can be when its capitals, centered at `y`, stay inside the ring. */
function chord(y: number, size: number): number {
  const edge = Math.abs(y) + size * 0.37;
  return edge < STAMP_INNER ? 2 * Math.sqrt(STAMP_INNER ** 2 - edge ** 2) : 0;
}

/** The rows at one size, or null when any of them would cross the ring. */
function stampAt(first: string | null, rows: string[], size: number): StampText | null {
  const smallMax = (size * STAMP_SMALL) / STAMP_LARGE;
  const smallHeight = first ? smallMax * 1.1 : 0;
  const top = -(smallHeight + rows.length * size) / 2;
  const fits = rows.every(
    (row, index) =>
      textWidth("interBold", row) * size <= chord(top + smallHeight + (index + 0.5) * size, size),
  );
  if (!fits) return null;
  if (!first) return { small: null, large: { rows, size } };
  const smallSize = fitSize("interBold", first, {
    max: Math.floor(smallMax),
    room: chord(top + smallHeight / 2, smallMax),
    letterSpacing: STAMP_SPACING,
  });
  // The first word may shrink a little on its own; past that, every row shrinks.
  if (smallSize < Math.floor(smallMax * 0.8)) return null;
  return { small: { text: first, size: smallSize }, large: { rows, size } };
}

/**
 * The stamp sets its first word small and the rest large, as «REGÍSTRATE / AHORA», on one
 * row or two, whichever is larger inside the ring.
 */
export function fitStamp(stampField: string): StampText {
  const words = stampField.trim().toUpperCase().split(/\s+/);
  const first = words.length > 1 ? (words[0] ?? null) : null;
  const rest = first ? words.slice(1) : words;
  const splits = rest.map((_, index) =>
    [rest.slice(0, index).join(" "), rest.slice(index).join(" ")].filter(Boolean),
  );
  for (let size = STAMP_LARGE; size > 1; size -= 1) {
    for (const rows of splits) {
      const fitted = stampAt(first, rows, size);
      if (fitted) return fitted;
    }
  }
  return { small: null, large: { rows: [words.join(" ")], size: 1 } };
}

function stamp(text: string | undefined, layout: PosterLayout): string {
  if (!text) return "";
  const { x, y, r } = layout.stamp;
  const { small, large } = fitStamp(text);
  const first = small
    ? `<small style="font-size:${px(small.size)}">${escapeHtml(small.text)}</small>`
    : "";
  const rows = large.rows
    .map((row) => `<b style="font-size:${px(large.size)}">${escapeHtml(row)}</b>`)
    .join("");
  return `<div id="stamp" style="${at({ left: x - r, top: y - r, width: 2 * r, height: 2 * r })}"><span>${first}${rows}</span></div>`;
}

function header(input: TemplateInput, layout: PosterLayout): string {
  const { brand, fields } = input;
  const { library } = brand;
  const lockup = layout.lockup;
  const logoHeight = 80;
  const logo = need(library.logos, "horizontal-cream", library);
  const logoWidth = (logoHeight * logo.width) / logo.height;
  const edition = fields.edition
    ? `<span id="edition" style="left:${px(layout.tag.left)};top:${px(layout.tag.top)};font-size:${px(layout.tag.size)}">${escapeHtml(fields.edition)}</span>`
    : "";
  return `<div id="lockup" style="${at(lockup)}">${img(brand, logo, { left: (lockup.width - logoWidth) / 2, top: (lockup.height - logoHeight) / 2, width: logoWidth, height: logoHeight }, "logo")}</div>${edition}`;
}

function lead(fields: Record<string, string>, layout: PosterLayout): string {
  if (!fields.lead) return "";
  const box = layout.lead;
  return `<p id="lead" class="in" style="left:${px(box.left)};top:${px(box.top)};width:${px(box.width)}">${escapeHtml(fields.lead)}</p>`;
}

function styles(layout: PosterLayout, input: TemplateInput): string {
  const { format, brand } = input;
  const { width, height } = format;
  const c = POSTER;
  const factLine = layout.facts.columns === 1 && layout.facts.row > FACT_ROW ? 54 : 44;
  return `
      ${brand.fontFaces()}
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: ${c.sky}; }
      #sky { position: absolute; inset: 0; background: linear-gradient(180deg, ${c.skyTop} 0%, ${c.sky} 100%); }
      #stage { position: absolute; left: 0; top: 0; width: ${px(layout.canvas.width)}; height: ${px(layout.canvas.height)};
        transform: scale(${layout.scale}); transform-origin: 0 0; color: ${c.ink}; font-family: Inter, sans-serif; }
      #stage > * { position: absolute; }
      .art { display: block; }
      #frame { border: 3px solid ${c.ink}; border-radius: 44px; }
      .card { background: ${c.cream}; border: 3px solid ${c.ink}; border-radius: 40px; }
      #footer { border-radius: 30px; }
      #lockup { background: ${c.ink}; border-radius: 26px; }
      #lockup img { position: absolute; }
      #qr-code svg { display: block; width: 100%; height: 100%; }
      #edition { height: ${px(TAG.height)}; padding: 0 44px 0 40px; display: flex; align-items: center;
        background: ${c.red}; color: ${c.cream}; font: 700 34px/1 Inter, sans-serif;
        text-transform: uppercase; letter-spacing: 0.01em; white-space: nowrap;
        clip-path: polygon(0 0, calc(100% - 22px) 0, 100% 50%, calc(100% - 22px) 100%, 0 100%, 22px 50%); }
      #bubble { background: ${c.cream}; border-radius: 999px; display: flex; align-items: center; justify-content: center; }
      #bubble h1 { font-weight: 700; font-family: Arvo, serif; line-height: ${HEADLINE_LINE}; text-transform: uppercase;
        text-align: center; max-width: ${px(layout.headline.room)}; }
      #tail { position: absolute; fill: ${c.cream}; }
      .spark { position: absolute; width: 41px; height: 58px; fill: none; stroke: ${c.sky}; stroke-width: 6; stroke-linecap: round; }
      .spark.flip { transform: scaleX(-1); }
      #lead { font: 400 ${px(layout.lead.size)}/${px(layout.lead.line)} Inter, sans-serif; }
      #facts { list-style: none; display: grid; grid-template-columns: repeat(${layout.facts.columns}, auto);
        justify-content: start; column-gap: 0; row-gap: ${px(layout.facts.row - factLine)}; font: 700 ${px(layout.facts.size)}/${px(factLine)} Arvo, serif; }
      #facts.cols-2 { grid-template-columns: ${px(FACT_COLUMN)} auto; }
      #facts li { display: flex; align-items: center; gap: 20px; white-space: nowrap; }
      #facts small { font-size: 0.8em; }
      #facts svg { width: ${px(factLine - 10)}; height: ${px(factLine - 10)}; flex: none; fill: none; stroke: ${c.ink};
        stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      #pill { background: ${c.ink}; color: ${c.cream}; border-radius: 30px; padding: 18px 28px;
        display: flex; flex-direction: column; justify-content: center; gap: 4px; }
      #info-label { font: 400 21px/1.2 Inter, sans-serif; }
      #cta { font: 700 38px/1.1 Inter, sans-serif; white-space: nowrap; }
      #info-label { white-space: nowrap; }
      #stamp { border-radius: 50%; background: ${c.sky}; border: 6px solid ${c.cream};
        display: flex; align-items: center; justify-content: center; }
      #stamp span { display: flex; flex-direction: column; align-items: center; transform: rotate(8deg);
        text-transform: uppercase; line-height: 1; }
      #stamp small { font: 700 19px/1.1 Inter, sans-serif; letter-spacing: 0.04em; }
      #stamp small, #stamp b { white-space: nowrap; }
      #stamp b { font: 700 31px/1 Inter, sans-serif; }
      .label { font: 600 19px/1 Inter, sans-serif; }
      /* Inter's kerning widens some pairs, and these end where they were measured. */
      #edition, #cta, #info-label, #stamp, .label { font-kerning: none; }
      #divider { width: 2px; background: ${c.sky}; }
      #post { background: #b51f24; }
      #emilia-wrap { transform-origin: 50% 100%; }
      #light-clip { overflow: hidden; }
      #light-clip img { position: absolute; }
      #emilia-wrap img { position: absolute; }
      /* Motion: the poster settles in the first second, Emilia sways and the stamp spins in. */
      /* Whatever has no entrance of its own fades in, so the first frame is the empty sky. */
      :where(#stage > *) { animation: fade 600ms linear 300ms both; }
      .in { animation: rise 800ms ${EASE_OUT} 500ms both; }
      .rise { animation: rise 800ms ${EASE_OUT} 300ms both; }
      .pop { animation: pop 700ms ${POP} 250ms both; transform-origin: 80% 100%; }
      .slide { animation: slide 800ms ${EASE_OUT} 700ms both; }
      #lockup { animation: fall 700ms ${EASE_OUT} both; }
      #edition { animation: slide 700ms ${EASE_OUT} 200ms both; }
      #tail { animation: fade 400ms linear 600ms both; }
      #lead { animation-delay: 550ms; }
      #facts { animation-delay: 700ms; }
      #shrimp { animation: perch 800ms ${POP} 900ms both; }
      #emilia-wrap { animation: fade 600ms linear 300ms both, sway 2.8s ease-in-out 1.6s 2; }
      #stamp { animation: spin 900ms ${POP} 1s both; }
      #stage { animation: out 600ms ease-in ${EXIT_AT}s forwards; }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes fall { from { opacity: 0; transform: translateY(-30px); } to { opacity: 1; transform: none; } }
      @keyframes slide { from { opacity: 0; transform: translateX(-40px); } to { opacity: 1; transform: none; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
      @keyframes perch { from { opacity: 0; transform: translateY(40%); } to { opacity: 1; transform: none; } }
      @keyframes sway { 25% { transform: rotate(-3deg); } 75% { transform: rotate(3deg); } }
      @keyframes spin { from { opacity: 0; transform: scale(0.3) rotate(-90deg); } to { opacity: 1; transform: none; } }
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes out { to { opacity: 0; } }`;
}

function composeAnnouncement(input: TemplateInput): string {
  const { format, locale, brand, fields } = input;
  const { width, height } = format;
  const target = codeOf(input);
  const layout = posterLayout(format, fields, target !== null);
  const { library } = brand;
  const badge = img(brand, need(library.partners, "mlh", library), layout.badge, "badge");
  const stage = `<div id="stage">
      <div id="frame" style="${at(layout.frame)}"></div>
      ${scene(input, layout)}
      ${header(input, layout)}
      ${bubble(fields, layout)}
      ${lead(fields, layout)}
      ${facts(fields, layout)}
      ${qr(input, layout, target)}
      ${address(fields, layout)}
      ${footer(input, layout)}
      ${badge}
    </div>`;
  return `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=${width}, height=${height}" />
    <style>${styles(layout, input)}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-no-timeline data-start="0" data-duration="${DURATION}" data-width="${width}" data-height="${height}">
      <div id="sky" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="0"></div>
      <div id="poster" class="clip" data-start="0" data-duration="${DURATION}" data-track-index="1">${stage}</div>
    </div>
  </body>
</html>
`;
}
