import type { CampaignFormat } from "@hackos/shared/campaign-render";
import type { Box } from "../blocks/poster.js";
import { qrTarget } from "../blocks/qr.js";
import { fitLines, fitSize, textWidth } from "../blocks/text-fit.js";

export interface TextBlock extends Box {
  size: number;
}

/** Navy over the photo: how opaque it is at each point along one axis, in pixels. */
export interface Scrim {
  axis: "x" | "y";
  stops: readonly { at: number; alpha: number }[];
}

export interface PlacesLeftLayout {
  shape: "tall" | "wide";
  /** Pixels per unit of the published covers (1080 across, or 1920 × 1080). */
  unit: number;
  /** The same for small texts, which shrink less in a small format. */
  textUnit: number;
  safe: Box;
  status: TextBlock | null;
  before: TextBlock | null;
  count: TextBlock;
  after: TextBlock | null;
  dates: TextBlock | null;
  place: (TextBlock & { lines: number }) | null;
  cta: TextBlock | null;
  qr: Box | null;
  /** The whole drawing, light included. */
  emilia: Box;
  /** Emilia herself, from the beacon to the feet. */
  bird: Box;
  scrims: readonly Scrim[];
}

type Fields = Readonly<Record<string, string>>;

/** Sizes of the published covers, in their own pixels: 9:16, 4:5 and 16:9. */
const STORY = { word: 128, count: 330, titleGap: 34, dates: 54, ctaGap: 26, emilia: 407 };
const POST = { word: 100, count: 250, titleGap: 22, dates: 46, ctaGap: 18, emilia: 312 };
const WIDE = { word: 130, count: 360, titleGap: 20, dates: 50, ctaGap: 34, emilia: 407 };
type Sizes = typeof STORY;

export const WORD_LINE = 0.9;
export const COUNT_LINE = 0.86;
/** Keeps the tail of a Q off the number. */
const TAIL = 0.1;
export const DATES_LINE = 1.05;
export const PLACE_LINE = 1.3;
const PLACE_SIZE = 32;
export const PLACE_SPACING = 0.02;
export const DATES_SPACING = -0.01;
const PLACE_GAP = 6;

export const PILL = { size: 30, letterSpacing: 0.14, padding: 26, height: 62, dot: 18, dotGap: 14 };

/** Where Emilia is inside her drawing, as fractions of it. */
const BIRD = { left: 0.26, right: 0.74, top: 0.07, bottom: 0.975 };
const DRAWING_RATIO = 560 / 760;
/** How large she gets when there is no photo behind her. */
const EMILIA_ALONE = 760;
const QR_SIDE = 280;
const QR_MIN = 200;

const bottomOf = (box: Box) => box.top + box.height;
const rightOf = (box: Box) => box.left + box.width;

interface Frame {
  wide: boolean;
  unit: number;
  textUnit: number;
  sizes: Sizes;
  safe: Box;
}

function frameOf({ width, height, safe }: CampaignFormat): Frame {
  const ratio = width / height;
  const wide = ratio > 1.2;
  const unit = wide ? Math.min(width / 1920, height / 1080) : width / 1080;
  return {
    wide,
    unit,
    textUnit: Math.max(unit, 0.72),
    sizes: wide ? WIDE : ratio < 0.65 ? STORY : POST,
    safe: {
      left: safe.left,
      top: safe.top,
      width: width - safe.left - safe.right,
      height: height - safe.top - safe.bottom,
    },
  };
}

/** A pill around one line, which shrinks inside it to keep the pill within `room`. */
function pill(
  text: string | undefined,
  frame: Frame,
  { left, top, room, lead }: { left: number; top: number; room: number; lead: number },
): TextBlock | null {
  if (!text) return null;
  const { textUnit } = frame;
  const { letterSpacing } = PILL;
  const around = (2 * PILL.padding + lead) * textUnit;
  const upper = text.toUpperCase();
  const max = Math.floor(PILL.size * textUnit);
  const size = fitSize("interExtrabold", upper, { max, room: room - around, letterSpacing });
  const width = around + size * textWidth("interExtrabold", upper, letterSpacing);
  return { left, top, width, height: PILL.height * textUnit, size };
}

interface DetailTexts {
  dates: TextBlock | null;
  place: PlacesLeftLayout["place"];
  width: number;
  height: number;
}

/** The place under the date, measured from the safe zone's left edge and a top of 0. */
function detailTexts(fields: Fields, { sizes, safe, textUnit }: Frame, room: number): DetailTexts {
  const { left } = safe;
  let dates: DetailTexts["dates"] = null;
  if (fields.dates) {
    const letterSpacing = DATES_SPACING;
    const max = Math.floor(sizes.dates * textUnit);
    const size = fitSize("interBlack", fields.dates, { max, room, letterSpacing });
    const width = size * textWidth("interBlack", fields.dates, letterSpacing);
    dates = { left, top: 0, width, height: size * DATES_LINE, size };
  }
  const top = dates ? dates.height + PLACE_GAP * textUnit : 0;
  const place = fields.place ? placeBlock(fields.place, { left, top, room, textUnit }) : null;
  return {
    dates,
    place,
    width: Math.max(dates?.width ?? 0, place?.width ?? 0),
    height: place ? bottomOf(place) : (dates?.height ?? 0),
  };
}

/** One line, or two when one would leave the text too small to read. */
function placeBlock(
  text: string,
  { left, top, room, textUnit }: { left: number; top: number; room: number; textUnit: number },
) {
  // The box is drawn in whole pixels: half a pixel less would wrap a full line.
  const width = Math.floor(room);
  const fit = { max: Math.floor(PLACE_SIZE * textUnit), room: width, letterSpacing: PLACE_SPACING };
  const single = fitSize("interBold", text, fit);
  if (single >= fit.max * 0.8) {
    const drawn = single * textWidth("interBold", text, PLACE_SPACING);
    return { left, top, width: drawn, height: single * PLACE_LINE, size: single, lines: 1 };
  }
  const size = fitLines("interBold", text, { ...fit, lines: 2 });
  return { left, top, width, height: 2 * size * PLACE_LINE, size, lines: 2 };
}

/** Date, place and web address: stacked when tall, in a row when wide, ending at the safe zone. */
function details(fields: Fields, frame: Frame, room: number) {
  const { wide, sizes, safe, textUnit } = frame;
  const cta = pill(fields.cta, frame, { left: safe.left, top: 0, room, lead: 0 });
  const gap = sizes.ctaGap * textUnit;
  // In a row the address keeps its size up to 42 % of the room.
  const reserved = wide && cta ? gap + Math.min(cta.width, room * 0.42) : 0;
  const texts = detailTexts(fields, frame, room - reserved);
  const down = <T extends TextBlock>(block: T | null, by: number): T | null =>
    block && { ...block, top: block.top + by };
  const bottom = bottomOf(safe);

  if (wide) {
    const height = Math.max(texts.height, cta?.height ?? 0);
    const top = bottom - height;
    const textTop = top + (height - texts.height) / 2;
    const left = safe.left + (texts.width > 0 ? texts.width + gap : 0);
    const ctaTop = top + (height - PILL.height * textUnit) / 2;
    return {
      top,
      dates: down(texts.dates, textTop),
      place: down(texts.place, textTop),
      cta: pill(fields.cta, frame, { left, top: ctaTop, room: safe.left + room - left, lead: 0 }),
    };
  }
  const ctaTop = bottom - (cta?.height ?? 0);
  const top = ctaTop - (cta && texts.height > 0 ? gap : 0) - texts.height;
  return {
    top,
    dates: down(texts.dates, top),
    place: down(texts.place, top),
    cta: down(cta, ctaTop),
  };
}

/** The words around the number share one size; the number is fitted on its own. */
function title(fields: Fields, frame: Frame, top: number, limit: number, room: number) {
  const { sizes, safe, unit } = frame;
  const words = [fields.before, fields.after].filter((text) => text).length;
  const tail = fields.before ? TAIL * sizes.word : 0;
  const needed = (words * sizes.word * WORD_LINE + tail + sizes.count * COUNT_LINE) * unit;
  const scale = unit * Math.min(1, (limit - top) / needed);
  const max = Math.floor(sizes.word * scale);
  const size = Math.min(
    ...[fields.before, fields.after].map((text) =>
      fitSize("arvoBold", (text ?? "").toUpperCase(), { max, room }),
    ),
  );
  const word = (text: string | undefined, wordTop: number): TextBlock | null =>
    text
      ? {
          left: safe.left,
          top: wordTop,
          width: textWidth("arvoBold", text.toUpperCase()) * size,
          height: size * WORD_LINE,
          size,
        }
      : null;
  const digits = fields.count ?? "";
  const countSize = fitSize("arvoBold", digits, { max: Math.floor(sizes.count * scale), room });
  const before = word(fields.before, top);
  const count = {
    left: safe.left,
    top: before ? bottomOf(before) + size * TAIL : top,
    width: textWidth("arvoBold", digits) * countSize,
    height: countSize * COUNT_LINE,
    size: countSize,
  };
  return { before, count, after: word(fields.after, bottomOf(count)) };
}

/** Her drawing `height` tall, with her right side and her feet where asked. */
function emiliaAt(height: number, right: number, feet: number) {
  const width = height * DRAWING_RATIO;
  const emilia = {
    left: right - width * BIRD.right,
    top: feet - height * BIRD.bottom,
    width,
    height,
  };
  const bird = {
    left: emilia.left + width * BIRD.left,
    top: emilia.top + height * BIRD.top,
    width: width * (BIRD.right - BIRD.left),
    height: height * (BIRD.bottom - BIRD.top),
  };
  return { emilia, bird };
}

/** Emilia at the bottom right; with a QR code she stands on its card, or beside it when wide. */
function corner(frame: Frame, qr: Box | null, photo: boolean, titleBottom: number) {
  const { wide, unit, sizes, safe } = frame;
  const right = rightOf(safe);
  const bottom = bottomOf(safe);
  const small = sizes.emilia * unit;
  if (wide) {
    const height = photo ? small : safe.height;
    const beside = photo ? right - 283 * unit : right - 60 * unit;
    const feet = photo && !qr ? bottom - 66 * unit : bottom;
    return emiliaAt(height, qr ? qr.left - 30 * unit : beside, feet);
  }
  const feet = qr ? qr.top : bottom;
  const free = Math.min(EMILIA_ALONE * unit, feet - titleBottom);
  const height = photo ? small : Math.max(small, free);
  const birdWidth = height * DRAWING_RATIO * (BIRD.right - BIRD.left);
  return emiliaAt(height, qr ? qr.left + (qr.width + birdWidth) / 2 : right, feet);
}

function qrCard(fields: Fields, { safe, unit }: Frame): Box | null {
  if (!placesLeftQr(fields)) return null;
  const side = Math.max(QR_SIDE * unit, QR_MIN);
  return { left: rightOf(safe) - side, top: bottomOf(safe) - side, width: side, height: side };
}

/** Only the request's own link: the published covers carry no code beside the web address. */
export const placesLeftQr = (fields: Fields): string | null => qrTarget({ qr: fields.qr ?? "" });

/**
 * The covers' gradients, moved to where this request's text ends: at least `TEXT_ALPHA`
 * under every text, which keeps the lightest photo dark enough to read on, and nearly clear
 * over the people in between.
 */
export const TEXT_ALPHA = 0.8;

function scrimsOf(
  frame: Frame,
  { height }: CampaignFormat,
  text: { right: number; titleBottom: number; detailsTop: number },
): Scrim[] {
  if (frame.wide) {
    return [
      {
        axis: "x",
        stops: [
          { at: 0, alpha: 0.97 },
          { at: text.right * 0.8, alpha: 0.9 },
          { at: text.right, alpha: TEXT_ALPHA },
          { at: text.right + 350 * frame.unit, alpha: 0.35 },
          { at: text.right + 640 * frame.unit, alpha: 0 },
        ],
      },
      {
        axis: "y",
        stops: [
          { at: height * 0.7, alpha: 0 },
          { at: height, alpha: 0.6 },
        ],
      },
    ];
  }
  const between = text.detailsTop - text.titleBottom;
  return [
    {
      axis: "y",
      stops: [
        { at: 0, alpha: 0.96 },
        { at: text.titleBottom * 0.8, alpha: 0.86 },
        { at: text.titleBottom, alpha: TEXT_ALPHA },
        { at: text.titleBottom + between * 0.3, alpha: 0.1 },
        { at: text.titleBottom + between * 0.75, alpha: 0.3 },
        { at: text.detailsTop, alpha: TEXT_ALPHA },
        { at: height, alpha: 0.97 },
      ],
    },
  ];
}

export function placesLeftLayout(
  format: CampaignFormat,
  fields: Fields,
  photo: boolean,
): PlacesLeftLayout {
  const frame = frameOf(format);
  const { safe, unit, textUnit, sizes, wide } = frame;
  const gap = 24 * unit;
  const dot = PILL.dot + PILL.dotGap;
  const status = pill(fields.status, frame, {
    left: safe.left,
    top: safe.top,
    room: safe.width,
    lead: dot,
  });
  const titleTop = status ? bottomOf(status) + sizes.titleGap * unit : safe.top;
  const qr = qrCard(fields, frame);
  const titleIn = (limit: number, room: number) => title(fields, frame, titleTop, limit, room);
  const endOf = (block: ReturnType<typeof title>) => bottomOf(block.after ?? block.count);

  const loose = titleIn(bottomOf(safe), safe.width);
  const { emilia, bird } = corner(frame, qr, photo, endOf(loose));
  const room = Math.min(bird.left, qr?.left ?? bird.left) - gap - safe.left;
  const { top: detailsTop, dates, place, cta } = details(fields, frame, room);
  // Beside Emilia the title ends before her; above her it has the whole width.
  const words = titleIn(detailsTop - gap, bird.top < endOf(loose) ? room : safe.width);

  const texts = [status, words.before, words.count, words.after, dates, place];
  return {
    shape: wide ? "wide" : "tall",
    unit,
    textUnit,
    safe,
    status,
    ...words,
    dates,
    place,
    cta,
    qr,
    emilia,
    bird,
    scrims: scrimsOf(frame, format, {
      right: Math.max(...texts.map((box) => (box ? rightOf(box) : 0))),
      titleBottom: endOf(words),
      detailsTop,
    }),
  };
}
