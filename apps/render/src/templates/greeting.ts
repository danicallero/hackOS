import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { isDarkGreeting } from "@hackos/shared/campaign-template-brand";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  FLAT_CSS,
  FLAT_FEET,
  FLAT_RATIO,
  type FlatTone,
  flatEmilia,
  flatMotionCss,
} from "../blocks/flat-emilia.js";
import { EASE_OUT, ENTRANCES, exitAndKeyframes, POP } from "../blocks/motion.js";
import {
  galleriesHeight,
  MASTHEAD_CSS,
  type Masthead,
  masthead,
  mastheadHtml,
  OPEN_WORDS_CSS,
  openCanvas,
  stacked,
  whiteGalleries,
} from "../blocks/open-air.js";
import { at, type Box, legible, OPEN_SKY, px } from "../blocks/poster.js";
import {
  type Canvas,
  clamp,
  type Fitted,
  fitText,
  sceneDocument,
  textBlock,
} from "../blocks/scene.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

const DURATION = 9;
const GESTURE_AT = 0.9;

/**
 * #1420: a greeting for a date in the calendar or a moment of the edition. The drawing chooses the
 * scene around it: the New Year grapes are eaten at night, with fireworks.
 */
export const greetingTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.greeting,
  durationSeconds: DURATION,
  stillAtSeconds: 5.5,
  sampleFields: {
    headline: "¡Feliz 2027!",
    lead: "Este año toca hackathon: nos vemos en febrero.",
    drawing: "newYear",
    edition: "5ª edición",
  },
  compose: composeGreeting,
};

export type GreetingDrawing = (typeof CAMPAIGN_TEMPLATES.greeting.fieldValues.drawing)[number];

interface Scenery {
  sky: string;
  ground: string;
  words: string;
  tag: string;
  /** What falls or bursts around her. */
  air: "fireworks" | "confetti" | "snow" | null;
  confetti: readonly string[];
}

const NIGHT: Scenery = {
  sky: `linear-gradient(180deg, ${shade("navy")} 0%, ${shade("navyGlow")} 100%)`,
  ground: shade("navy"),
  words: shade("paper"),
  tag: shade("red"),
  air: "fireworks",
  confetti: [shade("yellow"), shade("skyPlain"), shade("paper"), shade("red")],
};
const DAY: Scenery = {
  sky: OPEN_SKY,
  ground: shade("seaMiddle"),
  words: shade("navy"),
  tag: shade("red"),
  air: null,
  confetti: [],
};

const SCENERY: Record<GreetingDrawing, Scenery> = {
  newYear: NIGHT,
  party: { ...NIGHT, air: "confetti" },
  gift: {
    sky: shade("red"),
    ground: shade("redFold"),
    words: shade("paper"),
    tag: shade("navy"),
    air: "snow",
    confetti: [shade("paper")],
  },
  favourite: {
    sky: shade("yellow"),
    ground: shade("yellowEdge"),
    words: shade("navy"),
    tag: shade("red"),
    air: "confetti",
    confetti: [shade("red"), shade("paper"), shade("navy"), shade("skyPlain")],
  },
  hello: DAY,
  goodbye: DAY,
  ship: DAY,
};

const TONE: FlatTone = {
  ink: shade("navy"),
  fill: shade("skyTop"),
  ground: shade("paper"),
};

const drawingOf = (fields: Record<string, string>): GreetingDrawing =>
  CAMPAIGN_TEMPLATES.greeting.fieldValues.drawing.find((name) => name === fields.drawing) ??
  "newYear";

const LINE = { headline: 1.12, lead: 1.34 };

export interface GreetingLayout extends Canvas {
  isWide: boolean;
  masthead: Masthead;
  headline: Box & { fitted: Fitted };
  lead: (Box & { fitted: Fitted }) | null;
  emilia: Box;
  /** Where she stands: from here down it is ground. */
  floor: number;
}

export function greetingLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
): GreetingLayout {
  const canvas = openCanvas(format);
  const { safe, scale, isWide } = canvas;
  const isShort = !isWide && safe.height < 1000;
  const width = isWide ? safe.width * 0.44 : safe.width;
  const logoWidth = isWide ? Math.min(width, 620) : isShort ? 520 : 640;
  const left = isWide ? safe.left : safe.left + (width - logoWidth) / 2;
  const top = masthead(fields.edition, { left, top: 0, width: logoWidth });
  const headline = fitText("arvoBold", fields.headline ?? "", {
    max: isWide ? 150 : 160,
    width,
    height: isWide ? 330 : safe.height * (isShort ? 0.21 : 0.25),
    line: LINE.headline,
    lines: isWide ? 4 : 3,
  });
  const lead = fields.lead
    ? fitText("interSemibold", fields.lead, {
        max: Math.max(42, legible(0, scale)),
        width: width * (isWide ? 0.96 : 0.92),
        height: isWide ? 175 : isShort ? 96 : 130,
        line: LINE.lead,
      })
    : null;
  const heights = [top.box.height, headline.height, ...(lead ? [lead.height] : [])];
  const least = heights.reduce((sum, each) => sum + each, 0) + (heights.length - 1) * 30;
  const floor = safe.top + safe.height - (isWide ? 40 : 24);
  const emiliaRoom = isWide
    ? { width: safe.width - width - 30, height: floor - safe.top }
    : { width: safe.width, height: (floor - safe.top - least - 30) / FLAT_FEET };
  const height = Math.min(emiliaRoom.height, emiliaRoom.width / FLAT_RATIO);
  const emilia = {
    left: isWide
      ? safe.left + safe.width - (emiliaRoom.width + height * FLAT_RATIO) / 2
      : safe.left + (safe.width - height * FLAT_RATIO) / 2,
    top: floor - height * FLAT_FEET,
    width: height * FLAT_RATIO,
    height,
  };
  const area = {
    top: safe.top,
    height: isWide ? safe.height : Math.max(least, emilia.top - 30 - safe.top),
  };
  const [brandTop = 0, headlineTop = 0, leadTop = 0] = stacked(heights, area, isWide ? 56 : 48);
  const move = <T extends Box>(box: T): T => ({ ...box, top: box.top + brandTop });
  const centered = (fitted: Fitted, y: number) => ({
    left: isWide ? safe.left : safe.left + (width - fitted.width) / 2,
    top: y,
    width: fitted.width,
    height: fitted.height,
    fitted,
  });
  return {
    ...canvas,
    masthead: { logo: move(top.logo), tag: top.tag && move(top.tag), box: move(top.box) },
    headline: centered(headline, headlineTop),
    lead: lead && centered(lead, leadTop),
    emilia,
    floor,
  };
}

const wordsOf = ({ masthead, headline, lead }: GreetingLayout): Box[] => [
  masthead.box,
  headline,
  ...(lead ? [lead] : []),
];

const RAYS = 12;

/** Rays of two lengths with a spark past the short ones. */
function firework(
  { x, y, size }: { x: number; y: number; size: number },
  color: string,
  id: number,
) {
  const parts = Array.from({ length: RAYS }, (_, index) => {
    const turn = `rotate(${(index * 360) / RAYS})`;
    return index % 2 === 0
      ? `<path d="M0-26V-92" transform="${turn}"/>`
      : `<path d="M0-32V-62M0-86v.1" transform="${turn}"/>`;
  });
  const box = { left: x - size / 2, top: y - size / 2, width: size, height: size };
  return `<div class="firework" style="${at(box)};animation-delay:${500 + id * 420}ms"><svg viewBox="-100 -100 200 200" style="stroke:${color}">${parts.join("")}</svg></div>`;
}

/** In the corners of the sky and at her sides, where there are no words. */
function fireworks(layout: GreetingLayout, colors: readonly string[]) {
  const { canvas, emilia, isWide, headline } = layout;
  const { width } = canvas;
  const under = headline.top + headline.height;
  const spots = isWide
    ? [
        { x: emilia.left + 10, y: emilia.top + 60, size: 190 },
        { x: width - 90, y: emilia.top + 90, size: 230 },
        { x: width - 70, y: emilia.top + emilia.height * 0.62, size: 150 },
      ]
    : [
        { x: 40, y: 60, size: 230 },
        { x: width - 50, y: 90, size: 200 },
        { x: 90, y: Math.max(under + 170, emilia.top + 90), size: 210 },
        { x: width - 70, y: emilia.top + emilia.height * 0.62, size: 180 },
      ];
  const words = wordsOf(layout);
  return spots.map((spot, index) =>
    words.some((box) => overlaps(spot.x, spot.y, box, spot.size / 2))
      ? ""
      : firework(spot, colors[index % colors.length] ?? "", index),
  );
}

const overlaps = (x: number, y: number, box: Box, clear: number) =>
  x > box.left - clear &&
  x < box.left + box.width + clear &&
  y > box.top - clear &&
  y < box.top + box.height + clear;

/**
 * Spread by the golden ratio, so they look thrown and are the same in every file, and never over
 * the words.
 */
function confetti(layout: GreetingLayout, { air, confetti: colors }: Scenery): string[] {
  const { canvas, floor, scale } = layout;
  const words = wordsOf(layout);
  const count = Math.round((canvas.width * floor) / (air === "snow" ? 15_000 : 21_000));
  const size = clamp(16 / scale, 14, 22);
  return Array.from({ length: count }, (_, index) => {
    const x = ((index * 0.618034 + 0.13) % 1) * canvas.width;
    const y = ((index * 0.754878 + 0.07) % 1) * floor;
    if (words.some((box) => overlaps(x, y, box, 34))) return "";
    const isRound = air === "snow";
    const width = isRound ? size * (0.5 + (index % 3) * 0.3) : size * 1.5;
    const height = isRound ? width : size * 0.8;
    const turn = isRound ? 0 : (index * 47) % 180;
    return `<i class="bit" style="left:${px(x)};top:${px(y)};width:${px(width)};height:${px(height)};rotate:${turn}deg;border-radius:${isRound ? "50%" : "3px"};background:${colors[index % colors.length]};animation-delay:300ms, ${-((index * 0.3) % 3).toFixed(2)}s"></i>`;
  });
}

function styles(input: TemplateInput, { isWide }: GreetingLayout, scenery: Scenery): string {
  const drawing = drawingOf(input.fields);
  return `${MASTHEAD_CSS}
      ${OPEN_WORDS_CSS}
      ${FLAT_CSS}
      #stage { color: ${scenery.words}; text-align: ${isWide ? "left" : "center"}; }
      /* A filter, because their entrance animates the opacity up to 1. */
      [id^="gallery-"] { filter: opacity(${isDarkGreeting(drawing) ? 0.12 : 0.6}); }
      #ground { background: ${scenery.ground}; }
      #headline { line-height: ${LINE.headline}; }
      #lead { line-height: ${LINE.lead}; }
      /* Hers would be cut out with her; the scene has its own. */
      .turn-firework, .turn-firework-late, .turn-confetti { display: none; }
      #emilia .drawing .turn-cheers circle { fill: ${shade("yellow")}; }
      .firework svg { display: block; width: 100%; height: 100%; fill: none; stroke-width: 9; stroke-linecap: round; }
      ${ENTRANCES}
      .firework { animation: burst 900ms ${EASE_OUT} both; }
      .bit { animation: fade 600ms linear both, drift 3s ease-in-out infinite; }
      #logo { animation: fall 700ms ${EASE_OUT} both; }
      #edition { animation: slide 700ms ${EASE_OUT} 200ms both; }
      #headline { animation: pop 700ms ${POP} 300ms both; transform-origin: ${isWide ? "0%" : "50%"} 50%; }
      #lead { animation: rise 700ms ${EASE_OUT} 600ms both; }
      #emilia { animation: perch 800ms ${POP} 200ms both; }
      @keyframes burst { from { opacity: 0; transform: scale(0.1); } to { opacity: 1; transform: none; } }
      @keyframes drift { 50% { transform: translateY(26px); } }
      ${flatMotionCss(input.brand.library, [{ id: "emilia", name: drawing, start: GESTURE_AT }])}
      ${exitAndKeyframes(8.2)}`;
}

function composeGreeting(input: TemplateInput): string {
  const { format, fields, brand } = input;
  const layout = greetingLayout(format, fields);
  const { canvas, floor, headline, lead } = layout;
  const drawing = drawingOf(fields);
  const scenery = SCENERY[drawing];
  const ground = { left: 0, top: floor, width: canvas.width, height: canvas.height - floor };
  const air = [
    ...(scenery.air === "fireworks" ? fireworks(layout, scenery.confetti) : []),
    ...(scenery.air ? confetti(layout, scenery) : []),
  ];
  const stage = `${whiteGalleries(brand, layout, floor - galleriesHeight(layout))}
      <div id="ground" style="${at(ground)}"></div>
      ${air.join("")}
      ${mastheadHtml(brand, fields.edition, layout.masthead, isDarkGreeting(drawing) ? "cream" : "navy", scenery.tag)}
      ${textBlock("headline", headline.fitted, headline)}
      ${lead ? textBlock("lead", lead.fitted, lead) : ""}
      ${flatEmilia(brand.library, drawing, layout.emilia, { id: "emilia", tone: TONE, sticker: true })}`;
  return sceneDocument(input, layout, {
    seconds: DURATION,
    sky: scenery.sky,
    css: styles(input, layout, scenery),
    stage,
  });
}
