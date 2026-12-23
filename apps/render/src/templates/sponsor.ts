import type { CampaignFormat } from "@hackos/shared/campaign-render";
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
  need,
  POSTER,
  px,
  qrCard,
} from "../blocks/poster.js";
import { qrTarget } from "../blocks/qr.js";
import { fitLines, fitSize, textWidth, wrappedLines } from "../blocks/text-fit.js";
import type { BrandAsset } from "../brand/library.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
/** The folder is open and the cast has settled; nothing has started to leave. */
const STILL_AT = 4;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.9, 0.4)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/**
 * #1420: the welcome of one sponsor. It keeps what made the 2026 posts recognizable (a
 * folder holding the logo, the package as a code tag, a big welcome) in the look of the
 * 2027 registration poster: its sky, frame, lockup, speech bubble and red streetlight.
 *
 * The folder starts closed, opens, and the sheet with the logo comes out of it; at the end
 * it goes back in and the folder closes, so the last frame is the first and screens can
 * loop the MP4.
 */
export const sponsorTemplate: CampaignTemplate = {
  id: "sponsor",
  version: 1,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  requiredFields: ["headline", "sponsor"],
  optionalFields: ["package", "lead", "edition", "infoLabel", "cta", "qr", "logoSurface"],
  requiredImages: ["logo"],
  fieldMaxLength: {
    headline: 40,
    sponsor: 40,
    package: 12,
    lead: 140,
    edition: 14,
    infoLabel: 24,
    cta: 24,
    qr: 120,
  },
  fieldValues: { logoSurface: ["light", "dark"] },
  sampleFields: {
    headline: "¡Bienvenido, patrocinador!",
    sponsor: "Nimbora",
    package: "admin",
    lead: "Nimbora se une a HackUDC 2027 con un reto y un stand para conocerte.",
    edition: "5ª edición",
    infoLabel: "Más info en:",
    cta: "www.hackudc.com",
  },
  compose: composeSponsor,
};

/** The folder keeps the gold of the 2026 posts, from the palette's yellow and a darker back. */
const FOLDER = { front: "#f7d06a", back: "#dba53a" } as const;

interface Accent {
  fill: string;
  text: string;
}

const RED: Accent = { fill: POSTER.red, text: POSTER.cream };

/** The tab's color says the package at a glance; one that is not listed here gets the red. */
const ACCENTS: Readonly<Record<string, Accent>> = {
  root: RED,
  admin: { fill: POSTER.ink, text: POSTER.cream },
  user: { fill: POSTER.sky, text: POSTER.ink },
  collab: { fill: POSTER.cream, text: POSTER.ink },
};

/** The package's name without the angle brackets a request may already bring. */
export const packageName = (value: string): string => value.replace(/[<>/]/g, "").trim();

const TAB = { height: 80, size: 46, padding: 36, slant: 44 };
const NAME_SIZE = 84;
const TAB_LEFT = 14;
/** The space kept clear around the logo. */
const CLEAR = 36;
const NAME_LINE = 1.1;
const LEAD_LINE = 1.36;
const PILL_HEIGHT = 107;
const INFO_LABEL = 28;
/** How far the open cover leans out of the folder on each side. */
const LEAN = 22;
const CRAB_RATIO = 730 / 901;
const OCTOPUS_RATIO = 946 / 996;
/** How much of the octopus shows over the sheet. */
const PEEK = 0.54;
const SCALLOP_RATIO = 531 / 486;
const STREETLIGHT_RATIO = 762.57524 / 801.76925;

export interface Folder {
  /** From the top of the sheet to the bottom of the cover. */
  box: Box;
  back: Box;
  sheet: Box;
  /** Where the logo may be, its clear space already taken off. */
  logoAreas: [Box, Box];
  /** The cover's own top edge, open and closed; the tab stands on it. */
  cover: { open: number; closed: number };
  tab: { width: number; size: number };
  name: Box & { size: number; lines: number };
}

export interface SponsorLayout {
  arrangement: "wide" | "side" | "stack";
  canvas: { width: number; height: number };
  scale: number;
  safe: Box;
  frame: Box;
  lockup: Box;
  tag: Box & { size: number };
  bubble: Box;
  headline: { size: number; lines: number };
  tailInset: number;
  folder: Folder;
  lead: Box & { size: number };
  pill: Box;
  qr: Box;
  octopus: Box;
  crab: Box;
  scallop: Box;
  streetlight: Box | null;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The largest size, up to `max`, at which a paragraph fits its box without cutting a word. */
function paragraphSize(text: string, max: number, box: { width: number; height: number }) {
  let size = Math.min(
    max,
    ...text.split(/\s+/).map((word) => fitSize("interRegular", word, { max, room: box.width })),
  );
  const height = (at: number) =>
    wrappedLines("interRegular", text, { size: at, room: box.width }) * at * LEAD_LINE;
  while (size > 1 && height(size) > box.height) size -= 1;
  return size;
}

/** The sponsor's name on the cover: on one line or two, whichever is larger. */
function nameOnCover(sponsor: string, box: Box) {
  const twoLines = Math.floor((box.height - 40) / (2 * NAME_LINE));
  const one = fitSize("arvoBold", sponsor, { max: NAME_SIZE, room: box.width });
  const two = fitLines("arvoBold", sponsor, {
    max: Math.min(NAME_SIZE, twoLines),
    room: box.width,
    lines: 2,
  });
  const size = Math.max(one, two);
  return { ...box, size, lines: wrappedLines("arvoBold", sponsor, { size, room: box.width }) };
}

/**
 * Where the logo may be: above the tab across the whole sheet, or down to the cover in the
 * part of the sheet, centered, that the tab leaves free. A tall logo gains from the second.
 */
function logoAreas(sheet: Box, open: number, tabRight: number): [Box, Box] {
  const top = sheet.top + CLEAR;
  const center = sheet.left + sheet.width / 2;
  const half = Math.max(0, center - tabRight - CLEAR / 2);
  return [
    {
      left: sheet.left + CLEAR,
      top,
      width: sheet.width - 2 * CLEAR,
      height: open - TAB.height - CLEAR - top,
    },
    { left: center - half, top, width: 2 * half, height: open - CLEAR - top },
  ];
}

/** `aside` is what the characters in front of the cover take from the name on both sides. */
function folderIn(box: Box, fields: Record<string, string>, aside: number): Folder {
  const bottom = box.top + box.height;
  const left = box.left + LEAN;
  const width = box.width - 2 * LEAN;
  const coverHeight = clamp(box.height * 0.27, 150, 230);
  const open = bottom - coverHeight;
  const back = { left, top: box.top + clamp(box.height * 0.13, 60, 110), width, height: 0 };
  back.height = bottom - back.top;
  const sheet = {
    left: left + 40,
    top: box.top,
    width: width - 80,
    height: open - box.top + 24,
  };
  const tag = `<${packageName(fields.package ?? "")}>`;
  const size = fitSize("interBold", tag, {
    max: TAB.size,
    room: width * 0.7 - 2 * TAB.padding - TAB.slant,
  });
  const tabWidth = textWidth("interBold", tag) * size + 2 * TAB.padding;
  return {
    box,
    back,
    sheet,
    logoAreas: logoAreas(sheet, open, left + TAB_LEFT + tabWidth + TAB.slant),
    cover: { open, closed: back.top + 30 },
    tab: { width: tabWidth, size },
    name: nameOnCover(fields.sponsor ?? "", {
      left: left + 30 + aside,
      top: open,
      width: width - 60 - 2 * aside,
      height: coverHeight,
    }),
  };
}

/** The octopus looks over the top of the sheet, half of it behind. */
function peeking(folder: Box, center: number, width: number): Box {
  const height = width / OCTOPUS_RATIO;
  return { left: center - width / 2, top: folder.top - height * PEEK, width, height };
}

const standing = (center: number, bottom: number, height: number, ratio: number): Box => ({
  left: center - (height * ratio) / 2,
  top: bottom - height,
  width: height * ratio,
  height,
});

function headlineBubble(fields: Record<string, string>, at: Omit<Box, "height">) {
  const headline = fields.headline ?? "";
  const room = headlineWidth(at.width);
  const size = headlineSize(headline, room);
  const lines = headlineLines(headline, size, room);
  return {
    bubble: { ...at, height: lines * size * HEADLINE_LINE + 2 * BUBBLE_PAD },
    headline: { size, lines },
  };
}

const NOWHERE: Box = { left: 0, top: 0, width: 0, height: 0 };

/** Text on the left, the folder as tall as the frame on the right, the crab on the streetlight. */
function wideBlocks(fields: Record<string, string>, safe: Box) {
  const right = safe.left + safe.width;
  const bottom = safe.top + safe.height;
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  const folderWidth = Math.min(980, safe.width * 0.49);
  const box = {
    left: right - 36 - folderWidth,
    top: safe.top + 136,
    width: folderWidth,
    height: safe.height - 136 - 36,
  };
  const { bubble: b, headline } = headlineBubble(fields, {
    left: safe.left + 28,
    top: safe.top + 156,
    width: box.left - safe.left - 40,
  });
  const left = safe.left + 58;
  const qrSide = qrTarget(fields) ? 280 : 0;
  const qr = { left, top: bottom - 36 - qrSide, width: qrSide, height: qrSide };
  const pillLeft = left + (qrSide > 0 ? qrSide + 24 : 0);
  const pill = {
    left: pillLeft,
    top: bottom - 36 - PILL_HEIGHT,
    width: Math.min(440, box.left - 24 - pillLeft),
    height: PILL_HEIGHT,
  };
  const lightHeight = 680;
  const lightWidth = lightHeight * STREETLIGHT_RATIO;
  const crabCenter = box.left - 112;
  const light = {
    left: crabCenter - lightWidth * 0.35,
    top: pill.top - 116,
    width: lightWidth,
    height: lightHeight,
  };
  const crab = standing(crabCenter, light.top + 38, 290, CRAB_RATIO);
  const leadTop = b.top + b.height + 48;
  const leadBox = {
    left,
    top: leadTop,
    width: crab.left - 24 - left,
    height: (qrSide > 0 ? qr.top : light.top) - 28 - leadTop,
  };
  const scallop = standing(box.left + box.width - 84, bottom - 20, 170, SCALLOP_RATIO);
  return {
    frame: { left: safe.left, top: safe.top + 68, width: safe.width, height: safe.height - 68 },
    lockup,
    tag: editionTag(fields.edition, lockup, right - 420),
    bubble: b,
    headline,
    tailInset: 180,
    folder: folderIn(box, fields, 160),
    lead: { ...leadBox, size: paragraphSize(fields.lead ?? "", 38, leadBox) },
    pill,
    qr,
    octopus: peeking(box, box.left + box.width * 0.72, 236),
    crab,
    scallop,
    streetlight: light,
  };
}

/**
 * Lockup, bubble and folder one under the other. The words and the QR code go in a row under
 * the folder; in a square, too short for that row, they go in a column beside it.
 */
function stackBlocks(fields: Record<string, string>, safe: Box, beside: boolean) {
  const right = safe.left + safe.width;
  const bottom = safe.top + safe.height;
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  const { bubble: b, headline } = headlineBubble(fields, {
    left: safe.left + 28,
    top: safe.top + 156,
    width: safe.width - 56,
  });
  const hasQr = qrTarget(fields) !== null;
  const hasPill = Boolean(fields.cta ?? fields.infoLabel);
  const octopusWidth = 216;
  const folderTop = b.top + b.height + 10 + (PEEK * octopusWidth) / OCTOPUS_RATIO;
  const words = beside
    ? besideFolder(fields, safe, { hasQr, hasPill, top: b.top + b.height + 60 })
    : underFolder(fields, safe, { hasQr, hasPill });
  const box = {
    left: safe.left + 36,
    top: folderTop,
    width: words.folderRight - safe.left - 36,
    height: words.folderBottom - folderTop,
  };
  const crabHeight = beside ? 200 : clamp(box.height * 0.42, 220, 330);
  const crab = standing(
    box.left + box.width - crabHeight * (beside ? 0.3 : 0.36),
    box.top + box.height + 18,
    crabHeight,
    CRAB_RATIO,
  );
  const octopusCenter = box.left + box.width * 0.7;
  const scallop = standing(box.left + 62, box.top + box.height + 18, 150, SCALLOP_RATIO);
  return {
    frame: {
      left: safe.left,
      top: safe.top + 68,
      width: safe.width,
      height: bottom - safe.top - 68,
    },
    lockup,
    tag: editionTag(fields.edition, lockup, right),
    bubble: b,
    headline,
    tailInset: b.left + b.width - octopusCenter + octopusWidth * 0.4 + 105,
    folder: folderIn(box, fields, beside ? 108 : 160),
    lead: words.lead,
    pill: words.pill,
    qr: words.qr,
    octopus: peeking(box, octopusCenter, octopusWidth),
    crab,
    scallop,
    streetlight: null,
  };
}

interface Given {
  hasQr: boolean;
  hasPill: boolean;
}

function underFolder(fields: Record<string, string>, safe: Box, { hasQr, hasPill }: Given) {
  const right = safe.left + safe.width - 36;
  const bottom = safe.top + safe.height - 36;
  const left = safe.left + 48;
  const height = hasQr || fields.lead ? clamp(safe.height * 0.2, 250, 350) : PILL_HEIGHT;
  const rowTop = bottom - (hasPill || hasQr || fields.lead ? height : -36);
  const qr = hasQr
    ? { left: right - height, top: rowTop, width: height, height }
    : { ...NOWHERE, left: right, top: rowTop };
  const width = qr.left - left - (hasQr ? 36 : 12);
  const pill = {
    left,
    top: bottom - PILL_HEIGHT,
    width: Math.min(width, 520),
    height: PILL_HEIGHT,
  };
  const lead = { left, top: rowTop, width, height: (hasPill ? pill.top - 20 : bottom) - rowTop };
  return {
    lead: { ...lead, size: paragraphSize(fields.lead ?? "", 44, lead) },
    pill,
    qr,
    folderRight: right,
    folderBottom: rowTop - 48,
  };
}

/** The column beside the folder: the words, the QR code and the web address under it. */
function besideFolder(
  fields: Record<string, string>,
  safe: Box,
  { hasQr, hasPill, top }: Given & { top: number },
) {
  const right = safe.left + safe.width - 36;
  const bottom = safe.top + safe.height - 36;
  const width = hasQr || hasPill || fields.lead ? 400 : 0;
  const left = right - width;
  const pill = { left, top: bottom - PILL_HEIGHT, width, height: PILL_HEIGHT };
  const qrBottom = hasPill ? pill.top - 20 : bottom;
  const side = hasQr ? 300 : 0;
  const qr = { left: left + (width - side) / 2, top: qrBottom - side, width: side, height: side };
  const lead = { left, top, width, height: qr.top - (hasQr ? 28 : 0) - top };
  return {
    lead: { ...lead, size: paragraphSize(fields.lead ?? "", 38, lead) },
    pill,
    qr,
    folderRight: left - (width > 0 ? 40 : 0),
    folderBottom: bottom,
  };
}

const arrangementOf = (ratio: number): SponsorLayout["arrangement"] => {
  if (ratio > 1.5) return "wide";
  return ratio > 0.9 ? "side" : "stack";
};

/**
 * The scale at which the blocks fit the safe zone. Stacked, they need 1600 units of height
 * for the logo to be the largest thing in the piece.
 */
function scaleOf(
  { width, height, safe }: CampaignFormat,
  arrangement: SponsorLayout["arrangement"],
) {
  if (arrangement === "side") return width / 1400;
  const [across, down] = arrangement === "wide" ? [1796, 978] : [1080, 1600];
  return Math.min(
    (width - safe.left - safe.right) / across,
    (height - safe.top - safe.bottom) / down,
  );
}

export function sponsorLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
): SponsorLayout {
  const { width, height, safe } = format;
  const arrangement = arrangementOf(width / height);
  const scale = scaleOf(format, arrangement);
  const area = {
    left: safe.left / scale,
    top: safe.top / scale,
    width: (width - safe.left - safe.right) / scale,
    height: (height - safe.top - safe.bottom) / scale,
  };
  const blocks =
    arrangement === "wide"
      ? wideBlocks(fields, area)
      : stackBlocks(fields, area, arrangement === "side");
  return {
    arrangement,
    canvas: { width: width / scale, height: height / scale },
    scale,
    safe: area,
    ...blocks,
  };
}

/** The logo as large as it can be, whole and in its own proportions. */
export function fitLogo(logo: { width: number; height: number }, [above, beside]: [Box, Box]): Box {
  const [first, second] = [containIn(logo, above), containIn(logo, beside)];
  return second.width > first.width ? second : first;
}

function containIn(logo: { width: number; height: number }, area: Box): Box {
  const scale = Math.min(area.width / logo.width, area.height / logo.height);
  const width = logo.width * scale;
  const height = logo.height * scale;
  return {
    left: area.left + (area.width - width) / 2,
    top: area.top + (area.height - height) / 2,
    width,
    height,
  };
}

const n = (value: number) => Math.round(value * 10) / 10;

/** The cover: closed it is upright; open it leans out, wider at the top. */
function coverPath(back: Box, top: number, lean: number): string {
  const r = 30;
  const left = n(back.left);
  const right = n(back.left + back.width);
  const bottom = n(back.top + back.height);
  const y = n(top);
  return `M${left - lean} ${y + r}Q${left - lean} ${y} ${left - lean + r} ${y}L${right + lean - r} ${y}Q${right + lean} ${y} ${right + lean} ${y + r}L${right} ${bottom - r}Q${right} ${bottom} ${right - r} ${bottom}L${left + r} ${bottom}Q${left} ${bottom} ${left} ${bottom - r}Z`;
}

/** The tab stands on the cover's edge and goes a little under it. */
function tabPath(folder: Folder): string {
  const { back, cover, tab } = folder;
  const left = n(back.left + TAB_LEFT);
  const top = n(cover.open - TAB.height);
  const right = n(left + tab.width);
  const base = n(cover.open + 40);
  return `M${left} ${base}V${top + 22}Q${left} ${top} ${left + 22} ${top}H${right - 14}Q${right} ${top} ${right + 8} ${top + 14}L${right + TAB.slant} ${base}Z`;
}

function folderBack(folder: Folder, canvas: SponsorLayout["canvas"]): string {
  const { back } = folder;
  return `<svg id="folder-back" class="folder" viewBox="0 0 ${n(canvas.width)} ${n(canvas.height)}"><rect x="${n(back.left)}" y="${n(back.top)}" width="${n(back.width)}" height="${n(back.height)}" rx="30"/></svg>`;
}

function sheet(folder: Folder, logo: BrandAsset, input: TemplateInput): string {
  const { sheet: s } = folder;
  const placed = fitLogo(logo, folder.logoAreas);
  const inSheet = { ...placed, left: placed.left - s.left - 3, top: placed.top - s.top - 3 };
  const surface = input.fields.logoSurface ?? "light";
  return `<div id="sheet-back" class="sheet" style="${at(s)}"></div>
      <div id="sheet" class="sheet ${surface}" style="${at(s)}">${img(input.brand, logo, inSheet, "logo-image")}</div>`;
}

function folderFront(
  folder: Folder,
  canvas: SponsorLayout["canvas"],
  fields: Record<string, string>,
): string {
  const { name } = folder;
  const tag = packageName(fields.package ?? "");
  const tab = tag
    ? `<path id="tab" d="${tabPath(folder)}"/>`
    : `<path id="tab" class="plain" d="${tabPath({ ...folder, tab: { ...folder.tab, width: 220 } })}"/>`;
  const label = tag
    ? `<div id="package" style="left:${px(folder.back.left + TAB_LEFT + TAB.padding)};top:${px(folder.cover.open - TAB.height + 6)};font-size:${px(folder.tab.size)}"><i>&lt;</i>${escapeHtml(tag)}<i>&gt;</i></div>`
    : "";
  return `<svg id="folder-front" class="folder" viewBox="0 0 ${n(canvas.width)} ${n(canvas.height)}">${tab}<path id="cover" d="${coverPath(folder.back, folder.cover.open, LEAN)}"/></svg>
      ${label}
      <div id="sponsor" style="${at(name)};font-size:${px(name.size)}"><span>${escapeHtml(fields.sponsor ?? "")}</span></div>`;
}

function character(input: TemplateInput, name: string, box: Box): string {
  const { brand } = input;
  const asset = need(brand.library.characters, name, brand.library);
  return `<div id="${name}" class="character" style="${at(box)}">${img(brand, asset, { left: 0, top: 0, width: box.width, height: box.height }, `${name}-art`)}</div>`;
}

/** The streetlight behind the folder, its post carried on to the bottom edge. */
function streetlight(input: TemplateInput, layout: SponsorLayout): string {
  const light = layout.streetlight;
  if (!light) return "";
  const { brand } = input;
  const post = {
    left: light.left + light.width * (1042 / 1525),
    top: light.top + light.height - 2,
    width: light.width * (38 / 1525),
    height: Math.max(0, layout.canvas.height - (light.top + light.height) + 2),
  };
  const asset = need(brand.library.illustrations, "streetlight", brand.library);
  return `${img(brand, asset, light, "streetlight")}
      <div id="post" style="${at(post)}"></div>`;
}

/** A Coruña's galleries in white along the bottom edge, as on the waitlist pieces. */
function galleries(input: TemplateInput, { canvas }: SponsorLayout): string {
  const { brand } = input;
  const asset = need(brand.library.illustrations, "gallery1", brand.library);
  const count = Math.max(1, Math.round(canvas.width / 1000));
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

function lead(fields: Record<string, string>, { lead: box }: SponsorLayout): string {
  if (!fields.lead) return "";
  return `<p id="lead" class="in" style="${at(box)};font-size:${px(box.size)}">${escapeHtml(fields.lead)}</p>`;
}

function styles(input: TemplateInput, layout: SponsorLayout): string {
  const { width, height } = input.format;
  const { folder } = layout;
  const accent = ACCENTS[packageName(input.fields.package ?? "").toLowerCase()] ?? RED;
  const closedBy = folder.cover.open - folder.cover.closed;
  const hiddenBy = folder.cover.closed - folder.sheet.top + 12;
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
      [id^="gallery-"] { opacity: 0.32; }
      #frame { border: 3px solid ${c.ink}; border-radius: 44px; }
      .card { background: ${c.cream}; border: 3px solid ${c.ink}; border-radius: 40px; }
      #lockup { background: ${c.ink}; border-radius: 26px; }
      #qr-code svg { display: block; width: 100%; height: 100%; }
      ${EDITION_CSS}
      ${BUBBLE_CSS}
      ${ADDRESS_CSS}
      #post { background: #b51f24; }
      .folder { left: 0; top: 0; width: 100%; height: 100%; stroke: ${c.ink}; stroke-width: 4; stroke-linejoin: round; }
      #folder-back { fill: ${FOLDER.back}; }
      #cover, #tab.plain { fill: ${FOLDER.front}; }
      #tab { fill: ${accent.fill}; }
      .sheet { border: 3px solid ${c.ink}; border-radius: 22px; background: ${c.cream}; }
      #sheet-back { rotate: 1.6deg; }
      #sheet.light { background: #ffffff; }
      #sheet.dark { background: ${c.ink}; box-shadow: inset 0 0 0 4px ${c.cream}; }
      #logo-image { object-fit: contain; }
      #package { height: ${px(TAB.height)}; display: flex; align-items: center; color: ${accent.text};
        font-family: Inter, sans-serif; font-weight: 700; white-space: pre; }
      #package i { font-style: normal; opacity: 0.65; }
      #sponsor { display: flex; align-items: center; justify-content: center; text-align: center;
        font-family: Arvo, serif; font-weight: 700; line-height: ${NAME_LINE}; }
      #lead { font-family: Inter, sans-serif; font-weight: 400; line-height: ${LEAD_LINE}; }
      /* Motion: the folder is there from the first frame, closed. It opens, the logo comes
         out and the rest arrives; from 6.9 s all of it goes back, in the opposite order. */
      #tab, #package { animation: unfold 700ms ${EASE_OUT} 500ms both, fold 500ms ${EASE_IN} 7.3s forwards; }
      #cover { animation: open 700ms ${EASE_OUT} 500ms both, close 500ms ${EASE_IN} 7.3s forwards; }
      .sheet { animation: slide-out 800ms ${POP} 900ms both, slide-in 500ms ${EASE_IN} 7.1s forwards; }
      .pop { animation: pop 600ms ${POP} 300ms both, leave 400ms linear 6.9s forwards; transform-origin: 80% 100%; }
      #tail { animation: fade 300ms linear 700ms both, leave 400ms linear 6.9s forwards; }
      .in { animation: rise 700ms ${EASE_OUT} 700ms both, leave 400ms linear 6.9s forwards; }
      .rise { animation: rise 700ms ${EASE_OUT} 900ms both, leave 400ms linear 6.9s forwards; }
      .slide { animation: slide 700ms ${EASE_OUT} 1s both, leave 400ms linear 6.9s forwards; }
      #octopus { animation: peek 700ms ${POP} 1.5s both, hide 400ms ${EASE_IN} 6.8s forwards; }
      #crabLaptop, #scallop { animation: hop 700ms ${POP} 1.2s both, leave 400ms linear 6.9s forwards; }
      #scallop { animation-delay: 1.4s, 6.9s; }
      .character img { transform-origin: 50% 100%; animation: sway 2s ease-in-out 2.5s 2; }
      #scallop img { animation-duration: 1.5s; }
      @keyframes unfold { from { transform: translateY(${px(-closedBy)}); } to { transform: none; } }
      @keyframes fold { to { transform: translateY(${px(-closedBy)}); } }
      @keyframes open { from { d: path("${coverPath(folder.back, folder.cover.closed, 0)}"); } }
      @keyframes close { to { d: path("${coverPath(folder.back, folder.cover.closed, 0)}"); } }
      @keyframes slide-out { from { transform: translateY(${px(hiddenBy)}); } to { transform: none; } }
      @keyframes slide-in { to { transform: translateY(${px(hiddenBy)}); } }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes slide { from { opacity: 0; transform: translateX(-40px); } to { opacity: 1; transform: none; } }
      @keyframes pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
      @keyframes hop { from { opacity: 0; transform: translateY(30%) scale(0.8); } to { opacity: 1; transform: none; } }
      @keyframes peek { from { opacity: 0; transform: translateY(70%); } 20% { opacity: 1; } to { opacity: 1; transform: none; } }
      @keyframes hide { 80% { opacity: 1; } to { opacity: 0; transform: translateY(70%); } }
      @keyframes sway { 25% { transform: rotate(-3deg); } 75% { transform: rotate(3deg); } }
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes leave { to { opacity: 0; } }`;
}

function composeSponsor(input: TemplateInput): string {
  const { format, locale, fields, images } = input;
  const { width, height } = format;
  const logo = images.logo;
  if (!logo) throw new Error("The sponsor template needs the logo image");
  const layout = sponsorLayout(format, fields);
  const { folder, canvas } = layout;
  const target = qrTarget(fields);
  const stage = `<div id="stage">
      ${galleries(input, layout)}
      <div id="frame" style="${at(layout.frame)}"></div>
      ${streetlight(input, layout)}
      ${character(input, "octopus", layout.octopus)}
      ${folderBack(folder, canvas)}
      ${sheet(folder, logo, input)}
      ${folderFront(folder, canvas, fields)}
      ${header(input.brand, fields.edition, layout)}
      ${bubble(fields.headline ?? "", layout.headline.size, layout.bubble, layout.tailInset)}
      ${lead(fields, layout)}
      ${target ? qrCard(target, layout.qr) : ""}
      ${addressCard(fields, layout.pill, { labelSize: INFO_LABEL })}
      ${character(input, "crabLaptop", layout.crab)}
      ${character(input, "scallop", layout.scallop)}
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
