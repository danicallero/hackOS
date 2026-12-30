import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  at,
  type Box,
  BUBBLE_CSS,
  bubble,
  EDITION_CSS,
  editionTag,
  GALLERIES_OPACITY,
  HEADLINE_LINE,
  header,
  headlineLines,
  headlineSize,
  headlineWidth,
  img,
  LOCKUP,
  legible,
  need,
  POSTER,
  px,
} from "../blocks/poster.js";
import { clamp } from "../blocks/scene.js";
import {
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
import { shade } from "../brand/shades.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/**
 * #1420, H60: one prize and the project that won it.
 * It reveals a result, so a render needs the caller's word that it is already public.
 */
export const winnersTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.winners,
  durationSeconds: DURATION,
  stillAtSeconds: 4,
  sampleFields: {
    prize: "Premio del público",
    project: "Marea",
    position: "1",
    team: "Os Percebes",
    sponsorLabel: "Premio de",
    sponsor: "Nimbora",
    edition: "5ª edición",
  },
  compose: composeWinners,
};

const PROJECT: TextStyle = { font: "arvoBold", max: 150, lineHeight: 1.06 };
const TEAM: TextStyle = { font: "interBold", max: 50, lineHeight: 1.2 };
const MEMBERS: TextStyle = { font: "interRegular", max: 36, lineHeight: 1.34 };
const SPONSOR_SIZE = 36;
const SPONSOR_MIN = 26;
const SPONSOR_HEIGHT = 64;
const CREDITS_PAD = 18;
/** What the folded ends of the ribbon take on each side. */
export const RIBBON_END = 74;
const PHOTO_BORDER = 16;

type Text = Box & { size: number };

export interface WinnersLayout extends Scene {
  frame: Box;
  lockup: Box;
  tag: Text;
  bubble: Box;
  headline: { size: number; lines: number };
  ribbon: Box;
  project: Text;
  credits: Box;
  team: Text;
  members: Text;
  sponsor: Text & { lines: number };
  /** Where the photo goes, or the trophy when there is none. */
  showcase: Box;
}

type Credits = Pick<WinnersLayout, "credits" | "team" | "members" | "sponsor">;

/** A place of its own for the sponsor's chip, centered on its bottom edge. */
interface ChipPlace {
  left: number;
  width: number;
  bottom: number;
}

/**
 * The card with who made it, as tall as its words need, and the chip with who gives the prize:
 * under the card, or apart (`sponsorAt`) where the layout has a better place.
 */
function creditsCard(
  fields: Record<string, string>,
  box: Omit<Box, "height">,
  { membersMax, scale, sponsorAt }: { membersMax: number; scale: number; sponsorAt?: ChipPlace },
): Credits {
  const left = box.left + 34;
  const top = box.top + CREDITS_PAD;
  const width = box.width - 68;
  const team = fields.team ?? "";
  const teamSize = fitSize("interBold", team, { max: TEAM.max, room: width - 4 });
  const teamHeight = team ? teamSize * TEAM.lineHeight : 0;
  const members = fields.members ?? "";
  const membersRoom = Math.max(membersMax, linesHeight(members, legible(0, scale), width, MEMBERS));
  const membersSize = fitBox(members, { width, height: membersRoom }, MEMBERS);
  const membersHeight = members ? linesHeight(members, membersSize, width, MEMBERS) : 0;
  const words = teamHeight + membersHeight;
  const height = words > 0 ? words + 2 * CREDITS_PAD : 0;
  const under = { ...box, bottom: null, ...sponsorAt };
  const chip = sponsorChip(fields, under.width);
  return {
    credits: { ...box, height },
    team: { left, top, width, height: teamHeight, size: teamSize },
    members: { left, top: top + teamHeight, width, height: membersHeight, size: membersSize },
    sponsor: {
      ...chip,
      left: under.left + (under.width - chip.width) / 2,
      top:
        under.bottom === null
          ? box.top + height + (height > 0 ? 16 : 0)
          : under.bottom - chip.height,
    },
  };
}

/** On one line, or the label over the name when one line would make them too small. */
function sponsorChip(fields: Record<string, string>, room: number) {
  const { sponsorLabel, sponsor } = fields;
  const words = [sponsorLabel, sponsor].flatMap((text) => text || []);
  const sizeOf = (lines: string[]) =>
    Math.min(
      ...lines.map((text) => fitSize("interBold", text, { max: SPONSOR_SIZE, room: room - 64 })),
    );
  const oneLine = [words.join(" ")];
  const lines = sizeOf(oneLine) < SPONSOR_MIN ? words : oneLine;
  const size = sizeOf(lines);
  const widest = Math.max(...lines.map((text) => textWidth("interBold", text)));
  return {
    width: widest > 0 ? widest * size + 64 : 0,
    height: widest > 0 ? SPONSOR_HEIGHT + (lines.length - 1) * size * 1.2 : 0,
    size,
    lines: lines.length,
  };
}

const bottomOf = ({ top, height }: Box) => top + height;

function moved({ credits, team, members, sponsor }: Credits, by: number): Credits {
  const down = <T extends Box>(box: T): T => ({ ...box, top: box.top + by });
  return {
    credits: down(credits),
    team: down(team),
    members: down(members),
    sponsor: down(sponsor),
  };
}

/** The poster's bubble without its tail, since nobody in particular says it. */
function prizeBubble(
  fields: Record<string, string>,
  box: Omit<Box, "height">,
  { max, pad }: { max: number; pad: number },
) {
  const room = headlineWidth(box.width);
  const size = Math.min(max, headlineSize(fields.prize ?? "", room));
  const lines = headlineLines(fields.prize ?? "", size, room);
  return {
    bubble: { ...box, height: lines * size * HEADLINE_LINE + 2 * pad },
    headline: { size, lines },
  };
}

function ribbonOf(fields: Record<string, string>, ribbon: Box) {
  const project = {
    left: ribbon.left + RIBBON_END,
    top: ribbon.top + 12,
    width: ribbon.width - 2 * RIBBON_END,
    height: ribbon.height - 24,
  };
  return {
    ribbon,
    project: { ...project, size: fitBox(fields.project ?? "", project, PROJECT) },
  };
}

/** The words on the left, the photo or the trophy over its sponsor on the right. */
function wideBlocks(fields: Record<string, string>, { safe, scale }: Scene) {
  const width = safe.width * 0.56;
  const bottom = safe.top + safe.height;
  const at = { left: safe.left + 28, top: safe.top + 148, width };
  const prize = prizeBubble(fields, at, { max: 90, pad: 42 });
  const ribbon = { left: safe.left + 8, top: 0, width: width + 40, height: 150 };
  const left = safe.left + width + 88;
  const showcase = { left, top: safe.top + 100, width: safe.left + safe.width - 32 - left };
  const card = {
    left: ribbon.left + RIBBON_END / 2,
    top: 0,
    width: ribbon.width - RIBBON_END,
  };
  const credits = creditsCard(fields, card, {
    membersMax: 70,
    scale,
    sponsorAt: { ...showcase, bottom: bottom - 50 },
  });
  const { height } = credits.credits;
  // The project takes the height the other words leave, and what is still free opens the gaps.
  const free = bottom - 44 - bottomOf(prize.bubble) - 22 - ribbon.height - 40 - height;
  ribbon.height += clamp(free, 0, 90);
  const gap = clamp((free - 90) / 2, 0, 30);
  ribbon.top = bottomOf(prize.bubble) + 22 + gap;
  const words = moved(credits, bottomOf(ribbon) + 40 + gap);
  return {
    ...prize,
    ...ribbonOf(fields, ribbon),
    ...words,
    sponsor: credits.sponsor,
    showcase: { ...showcase, height: credits.sponsor.top - 40 - showcase.top },
  };
}

/** One under the other: prize, photo or trophy, project and credits. */
function stackBlocks(fields: Record<string, string>, { safe, scale }: Scene) {
  const short = safe.height < 1450;
  const at = { left: safe.left + 28, top: safe.top + 148, width: safe.width - 56 };
  const prize = prizeBubble(fields, at, short ? { max: 76, pad: 32 } : { max: 104, pad: 54 });
  const bottom = safe.top + safe.height;
  const measured = creditsCard(
    fields,
    { left: safe.left + 36, top: 0, width: safe.width - 72 },
    { membersMax: short ? 80 : 140, scale },
  );
  const { credits, sponsor } = measured;
  const height = Math.max(credits.height, sponsor.width > 0 ? bottomOf(sponsor) : 0);
  const top = bottom - 32 - height;
  const ribbonHeight = short ? 176 : 240;
  const ribbon = {
    left: safe.left + 8,
    top: top - 36 - ribbonHeight,
    width: safe.width - 16,
    height: ribbonHeight,
  };
  const showcaseTop = bottomOf(prize.bubble) + 22;
  return {
    ...prize,
    ...ribbonOf(fields, ribbon),
    ...moved(measured, top),
    showcase: {
      left: safe.left + 60,
      top: showcaseTop,
      width: safe.width - 120,
      height: ribbon.top - 14 - showcaseTop,
    },
  };
}

export function winnersLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
): WinnersLayout {
  const scene = sceneOf(format, { side: 1240, stack: 1080 });
  const { safe, arrangement } = scene;
  const blocks = arrangement === "wide" ? wideBlocks(fields, scene) : stackBlocks(fields, scene);
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  return {
    ...scene,
    frame: { left: safe.left, top: safe.top + 68, width: safe.width, height: safe.height - 72 },
    lockup,
    tag: editionTag(fields.edition, lockup, safe.left + safe.width),
    ...blocks,
  };
}

export interface Showcase {
  photo: Box | null;
  trophy: Box | null;
  medal: Box;
}

const MEDAL_RATIO = 200 / 270;
const TROPHY_RATIO = 560 / 626;

/** The photo whole, in its own proportions, or a big trophy, with the medal on its corner. */
export function showcaseOf(
  area: Box,
  image: { width: number; height: number } | undefined,
): Showcase {
  if (!image) {
    // The medal comes out of the trophy by a fifth of its width, and the two are centered as one.
    const height = Math.min(area.height - 20, 640, area.width / (TROPHY_RATIO * 1.2));
    const width = height * TROPHY_RATIO;
    const trophy = {
      left: area.left + (area.width - width * 1.12) / 2,
      top: area.top + (area.height - height) / 2,
      width,
      height,
    };
    const medalHeight = height * 0.58;
    return {
      photo: null,
      trophy,
      medal: {
        left: trophy.left + width * 0.72,
        top: trophy.top + height - medalHeight,
        width: medalHeight * MEDAL_RATIO,
        height: medalHeight,
      },
    };
  }
  const medalWidth = Math.min(190, area.height * 0.42);
  const room = { width: area.width - medalWidth * 0.5, height: area.height };
  const scale = Math.min(
    (room.width - 2 * PHOTO_BORDER) / image.width,
    (room.height - 2 * PHOTO_BORDER) / image.height,
  );
  const width = image.width * scale + 2 * PHOTO_BORDER;
  const height = image.height * scale + 2 * PHOTO_BORDER;
  const photo = {
    left: area.left + (area.width - width) / 2,
    top: area.top + (area.height - height) / 2,
    width,
    height,
  };
  return {
    photo,
    trophy: null,
    medal: {
      left: photo.left + width - medalWidth * 0.62,
      top: photo.top + height - (medalWidth / MEDAL_RATIO) * 0.9,
      width: medalWidth,
      height: medalWidth / MEDAL_RATIO,
    },
  };
}

const METALS: Readonly<Record<string, { face: string; edge: string }>> = {
  "1": { face: "#f7d06a", edge: "#dba53a" },
  "2": { face: "#e6ebf1", edge: "#a9b5c4" },
  "3": { face: "#e8aa7c", edge: "#bd7443" },
};

const STAR = "M100 52 113 84 148 87 121 109 130 143 100 125 70 143 79 109 52 87 87 84Z";

/** The number says the position; the metal only repeats it. */
function medal(position: string | undefined, box: Box): string {
  const { face, edge } = METALS[position ?? "1"] ?? { face: "#f7d06a", edge: "#dba53a" };
  const points = Array.from({ length: 40 }, (_, index) => {
    const angle = (index * Math.PI) / 20;
    const radius = index % 2 ? 86 : 96;
    return `${(100 + radius * Math.cos(angle)).toFixed(1)},${(100 + radius * Math.sin(angle)).toFixed(1)}`;
  });
  const mark = position
    ? `<text x="100" y="139" text-anchor="middle">${escapeHtml(position)}</text>`
    : `<path class="star" d="${STAR}"/>`;
  return `<div id="medal" style="${at(box)}"><svg viewBox="0 0 200 270" aria-hidden="true"><path class="ribbon-tail" d="M58 150 34 262 66 246 88 268 104 170ZM142 150 166 262 134 246 112 268 96 170Z"/><polygon points="${points.join(" ")}" fill="${edge}"/><circle cx="100" cy="100" r="72" fill="${face}"/>${mark}</svg></div>`;
}

function ribbon({ ribbon: box, project }: WinnersLayout, name: string): string {
  const { width: w, height: h } = box;
  const [end, drop] = [RIBBON_END, 26];
  const fold = 34;
  return `<div id="ribbon" style="${at(box)}"><svg viewBox="0 0 ${px(w).slice(0, -2)} ${px(h).slice(0, -2)}" aria-hidden="true">
        <path class="end" d="M0 ${drop}H${end}V${h + drop}H0L26 ${h / 2 + drop}ZM${w} ${drop}H${w - end}V${h + drop}H${w}L${w - 26} ${h / 2 + drop}Z"/>
        <path class="fold" d="M${fold} ${h}H${end}V${h + drop}ZM${w - fold} ${h}H${w - end}V${h + drop}Z"/>
        <rect x="${fold}" width="${w - 2 * fold}" height="${h}"/></svg></div>
      <div id="project" style="${at(project)};font-size:${px(project.size)}"><span>${escapeHtml(name)}</span></div>`;
}

const CONFETTI = [POSTER.red, POSTER.yellow, POSTER.cream, POSTER.ink, "#f27b7b", "#733b84"];

/**
 * Confetti behind the blocks. Every piece falls the whole canvas once in the video, from its
 * own point of the fall, so the loop has no seam; the golden ratio spreads them evenly.
 */
function confetti({ canvas }: Scene): string {
  const count = Math.round((canvas.width * canvas.height) / 30_000);
  return Array.from({ length: count }, (_, index) => {
    const left = ((index * 0.618034) % 1) * canvas.width;
    const start = -(((index * 0.754878) % 1) * DURATION).toFixed(2);
    const width = 14 + (index % 3) * 5;
    const color = CONFETTI[index % CONFETTI.length];
    return `<i class="confetti" style="left:${px(left)};width:${width}px;height:${width * (index % 2 ? 1 : 1.8)}px;background:${color};animation-delay:${start}s"></i>`;
  }).join("");
}

const line = (id: string, value: string | undefined, box: Text) =>
  value
    ? `<div id="${id}" class="late" style="${at(box)};font-size:${px(box.size)}"><span>${escapeHtml(value)}</span></div>`
    : "";

function credits(fields: Record<string, string>, layout: WinnersLayout): string {
  const { credits: card, sponsor } = layout;
  const label = fields.sponsorLabel ? `<span>${escapeHtml(fields.sponsorLabel)}</span>` : "";
  const name = fields.sponsor ? `<b>${escapeHtml(fields.sponsor)}</b>` : "";
  const chip =
    sponsor.width > 0
      ? `<div id="sponsor" class="late${sponsor.lines > 1 ? " two" : ""}" style="${at(sponsor)};font-size:${px(sponsor.size)}">${label}${name}</div>`
      : "";
  return `${card.height > 0 ? `<div id="credits" class="late" style="${at(card)}"></div>` : ""}
      ${line("team", fields.team, layout.team)}
      ${line("members", fields.members, layout.members)}
      ${chip}`;
}

function photo(input: TemplateInput, { photo: box }: Showcase): string {
  const image = input.images.project;
  if (!image || !box) return "";
  const inner = {
    left: PHOTO_BORDER - 3,
    top: PHOTO_BORDER - 3,
    width: box.width - 2 * PHOTO_BORDER,
    height: box.height - 2 * PHOTO_BORDER,
  };
  return `<div id="photo" style="${at(box)}">${img(input.brand, image, inner, "project-image")}</div>`;
}

function styles(layout: WinnersLayout): string {
  const c = POSTER;
  const { showcase, canvas } = layout;
  const reach = Math.hypot(canvas.width, canvas.height);
  const leave = "leave 400ms linear";
  return `
      [id^="gallery-"] { opacity: ${GALLERIES_OPACITY}; }
      #rays { left: ${px(showcase.left + showcase.width / 2 - reach)}; top: ${px(showcase.top + showcase.height / 2 - reach)};
        width: ${px(2 * reach)}; height: ${px(2 * reach)}; border-radius: 50%;
        background: repeating-conic-gradient(rgb(255 255 255 / 0.38) 0 9deg, transparent 9deg 18deg);
        animation: spin ${DURATION}s linear infinite; }
      .confetti { top: -60px; border-radius: 3px; animation: fall ${DURATION}s linear infinite; }
      #frame { border: 3px solid ${c.ink}; border-radius: 44px; }
      ${EDITION_CSS}
      ${BUBBLE_CSS}
      #bubble { border-radius: 44px; }
      .spark { display: none; }
      #ribbon svg, #medal svg { display: block; width: 100%; height: 100%; overflow: visible; }
      #ribbon rect { fill: ${c.ink}; }
      #ribbon .end { fill: ${c.red}; }
      #ribbon .fold { fill: ${shade("redFold")}; }
      #project { display: flex; align-items: center; justify-content: center; text-align: center; text-wrap: balance; color: ${c.cream};
        font-family: Arvo, serif; font-weight: 700; line-height: ${PROJECT.lineHeight}; }
      #credits { background: ${c.cream}; border: 3px solid ${c.ink}; border-radius: 32px; }
      #team { display: flex; align-items: center; justify-content: center; font-weight: 700; line-height: ${TEAM.lineHeight}; white-space: nowrap; }
      #members { text-align: center; text-wrap: balance; font-weight: 400; line-height: ${MEMBERS.lineHeight}; }
      #sponsor { display: flex; align-items: center; justify-content: center; gap: 0.28em; border-radius: 999px;
        background: ${c.ink}; color: ${c.cream}; font-weight: 400; white-space: nowrap; }
      #sponsor.two { flex-direction: column; gap: 0; line-height: 1.2; }
      #sponsor b { font-weight: 700; }
      #photo { background: #ffffff; border: 3px solid ${c.ink}; border-radius: 20px; rotate: -1.5deg; }
      #medal .ribbon-tail { fill: ${c.red}; }
      #medal .ribbon-tail, #medal polygon, #medal circle { stroke: ${c.ink}; stroke-width: 4; stroke-linejoin: round; }
      #medal text { font: 700 112px/1 Arvo, serif; fill: ${c.ink}; }
      #medal .star { fill: ${c.ink}; }
      /* The prize first, then the project, then who made it; all of it leaves before the end,
         and the rays and the confetti close their own cycle. */
      .pop { animation: pop 600ms ${POP} 300ms both, ${leave} 7.2s forwards; }
      #ribbon { animation: unroll 600ms ${EASE_OUT} 1.1s both, ${leave} 7.2s forwards; }
      #project { animation: fade 400ms linear 1.5s both, ${leave} 7.2s forwards; }
      #photo { animation: pop 600ms ${POP} 1.5s both, ${leave} 7.2s forwards; }
      #medal { animation: stamp 500ms ${EASE_OUT} 1.9s both, ${leave} 7.2s forwards; }
      .late { animation: rise 600ms ${EASE_OUT} 2.1s both, ${leave} 7.2s forwards; }
      #trophy { animation: pop 600ms ${POP} 1.5s both, ${leave} 7.2s forwards; }
      #trophy img { transform-origin: 50% 100%; animation: cheer 1s ease-in-out infinite; }
      @keyframes spin { to { transform: rotate(18deg); } }
      @keyframes fall { to { transform: translateY(${px(canvas.height + 120)}) rotate(720deg); } }
      @keyframes pop { from { opacity: 0; transform: scale(0.6); } to { opacity: 1; transform: none; } }
      @keyframes unroll { from { opacity: 0; transform: scaleX(0.1); } 30% { opacity: 1; } to { opacity: 1; transform: none; } }
      @keyframes stamp { from { opacity: 0; transform: scale(2) rotate(-25deg); } to { opacity: 1; transform: none; } }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes cheer { 50% { transform: translateY(-4%) rotate(3deg); } }
      @keyframes fade { from { opacity: 0; } to { opacity: 1; } }
      @keyframes leave { to { opacity: 0; } }`;
}

function trophy(brand: BrandStage, box: Box): string {
  const asset = need(brand.library.illustrations, "trophy", brand.library);
  const whole = { left: 0, top: 0, width: box.width, height: box.height };
  return `<div id="trophy" style="${at(box)}">${img(brand, asset, whole, "trophy-art")}</div>`;
}

function composeWinners(input: TemplateInput): string {
  const { format, fields, images, brand } = input;
  const layout = winnersLayout(format, fields);
  const show = showcaseOf(layout.showcase, images.project);
  const stage = `
      <div id="rays"></div>
      ${galleries(brand, layout.canvas)}
      ${confetti(layout)}
      <div id="frame" style="${at(layout.frame)}"></div>
      ${header(brand, fields.edition, layout)}
      ${bubble(fields.prize ?? "", layout.headline.size, layout.bubble, null)}
      ${photo(input, show)}
      ${ribbon(layout, fields.project ?? "")}
      ${show.trophy ? trophy(brand, show.trophy) : ""}
      ${medal(fields.position, show.medal)}
      ${credits(fields, layout)}`;
  return page(input, layout, { duration: DURATION, css: styles(layout), stage });
}
