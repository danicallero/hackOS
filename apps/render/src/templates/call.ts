import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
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
import {
  ADDRESS_CSS,
  addressCard,
  at,
  type Box,
  huggedCard,
  img,
  legible,
  need,
  OPEN_SKY,
} from "../blocks/poster.js";
import {
  type Canvas,
  type Fitted,
  figure,
  fitText,
  sceneDocument,
  textBlock,
} from "../blocks/scene.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

const DURATION = 8;

/**
 * #1420: a call for people (mentors, volunteers, sponsors) or any news that three figures back up,
 * after the waitlist posts of 2027. `announcement` is the registration poster, with its QR code
 * and its collaborators; this one has few words, set large.
 */
export const callTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.call,
  durationSeconds: DURATION,
  stillAtSeconds: 4,
  sampleFields: {
    headline: "¡Buscamos mentores!",
    lead: "Vive el HackUDC desde dentro y echa una mano a quien empieza.",
    fact1: "500+",
    fact1Label: "participantes",
    fact2: "36h",
    fact2Label: "de hacking",
    fact3: "100%",
    fact3Label: "open source",
    edition: "5ª edición",
    infoLabel: "Apúntate en:",
    cta: "hackudc.com/mentores",
  },
  compose: composeCall,
};

const LINE = { headline: 1.16, lead: 1.32, figure: 1.1, label: 1.2 };
const LABEL_SPACING = 0.04;
const EMILIA_RATIO = 1363 / 1600;
/** Her standing foot in the drawing. */
const EMILIA_FOOT = 0.72;
const PILL = { height: 107, label: 28 };
const FACT_GAP = 24;
/** The building of the wide formats: its cornice, as a part of its height. */
const BUILDING_RATIO = 989.94 / 987.2;

export interface CallFact {
  box: Box;
  figure: Fitted;
  label: Fitted;
}

export interface CallLayout extends Canvas {
  isWide: boolean;
  masthead: Masthead;
  headline: Box & { fitted: Fitted };
  lead: (Box & { fitted: Fitted }) | null;
  facts: CallFact[];
  pill: Box | null;
  emilia: Box;
  /** The galleries across the bottom, or the building on the right when wide. */
  buildingTop: number;
}

function factsIn(fields: Record<string, string>, width: number, scale: number) {
  const given = [1, 2, 3]
    .map((slot) => ({
      figure: fields[`fact${slot}`] ?? "",
      label: (fields[`fact${slot}Label`] ?? "").toUpperCase(),
    }))
    .filter(({ figure, label }) => figure || label);
  if (given.length === 0) return { height: 0, at: () => [] };
  const column = (width - FACT_GAP * (given.length - 1)) / given.length;
  const figureSize = Math.min(
    ...given.map(
      ({ figure }) =>
        fitText("arvoBold", figure, {
          max: 80,
          width: column,
          height: 100,
          line: LINE.figure,
          lines: 1,
        }).size,
    ),
  );
  const labelMax = legible(28, scale);
  // The space between the letters is outside the measure, so the words get that much less room.
  const room = column / (1 + LABEL_SPACING * 1.7);
  const labelAt = (label: string, max: number) =>
    fitText("interSemibold", label, {
      max,
      width: room,
      height: labelMax * LINE.label * 2,
      line: LINE.label,
      lines: 2,
    });
  const labelSize = Math.min(...given.map(({ label }) => labelAt(label, labelMax).size));
  const facts = given.map(({ figure, label }) => ({
    figure: fitText("arvoBold", figure, {
      max: figureSize,
      width: column,
      height: 100,
      line: LINE.figure,
      lines: 1,
    }),
    label: { ...labelAt(label, labelSize), width: Math.floor(column) },
  }));
  const height = Math.max(...facts.map(({ figure, label }) => figure.height + 6 + label.height));
  return {
    height,
    at: (left: number, top: number): CallFact[] =>
      facts.map((fact, index) => ({
        ...fact,
        box: { left: left + index * (column + FACT_GAP), top, width: column, height },
      })),
  };
}

const standingOn = (x: number, y: number, height: number): Box => ({
  left: x - height * EMILIA_RATIO * EMILIA_FOOT,
  top: y - height * 0.985,
  width: height * EMILIA_RATIO,
  height,
});

/** What the blocks may measure in each shape, in canvas units. */
function limitsOf(isWide: boolean, height: number) {
  if (isWide) return { emilia: 0, logo: 0.92, headline: 180, max: 92, lead: 96, gap: 44 };
  if (height < 1000) return { emilia: 104, logo: 0.84, headline: 190, max: 92, lead: 92, gap: 34 };
  if (height > 1300) return { emilia: 230, logo: 1, headline: 280, max: 112, lead: 124, gap: 62 };
  return { emilia: 150, logo: 1, headline: 260, max: 112, lead: 124, gap: 58 };
}

export function callLayout(format: CampaignFormat, fields: Record<string, string>): CallLayout {
  const canvas = openCanvas(format);
  const { safe, scale, isWide } = canvas;
  const limits = limitsOf(isWide, safe.height);
  const width = isWide ? safe.width * 0.54 : safe.width;
  const words = width - 20;
  const logoWidth = width * limits.logo;
  const top = masthead(fields.edition, {
    left: safe.left + (width - logoWidth) / 2,
    top: 0,
    width: logoWidth,
  });
  const headline = fitText("arvoBold", fields.headline ?? "", {
    max: limits.max,
    width: words,
    height: limits.headline,
    line: LINE.headline,
    lines: 3,
  });
  const lead = fields.lead
    ? fitText("interSemibold", fields.lead, {
        max: Math.max(40, legible(0, scale)),
        width: words,
        height: limits.lead,
        line: LINE.lead,
      })
    : null;
  const facts = factsIn(fields, width, scale);
  const hasPill = Boolean(fields.cta || fields.infoLabel);
  // Emilia stands on the tag, or on the logo when there is none, and counts as part of it.
  const heights = {
    masthead: limits.emilia + top.box.height,
    headline: headline.height,
    ...(lead && { lead: lead.height }),
    ...(facts.height > 0 && { facts: facts.height }),
    ...(hasPill && { pill: PILL.height }),
  };
  const names = Object.keys(heights) as (keyof typeof heights)[];
  const least = Object.values(heights).reduce((sum, each) => sum + each + 24, 0);
  // The galleries show as whole as the words let them.
  const buildingTop = isWide
    ? canvas.canvas.height * 0.4
    : Math.max(canvas.canvas.height - galleriesHeight(canvas), safe.top + least);
  const area = {
    top: safe.top,
    height:
      (isWide ? safe.top + safe.height : Math.min(buildingTop - 24, safe.top + safe.height)) -
      safe.top,
  };
  const starts = stacked(Object.values(heights), area, limits.gap);
  const startOf = (name: keyof typeof heights) => starts[names.indexOf(name)] ?? 0;
  const down = startOf("masthead") + limits.emilia;
  const move = <T extends Box>(box: T): T => ({ ...box, top: box.top + down });
  const placed = {
    logo: move(top.logo),
    tag: top.tag && move(top.tag),
    box: move(top.box),
  };
  const centered = (fitted: Fitted, y: number) => ({
    left: safe.left + (width - fitted.width) / 2,
    top: y,
    width: fitted.width,
    height: fitted.height,
    fitted,
  });
  const buildingLeft = safe.left + width + 60;
  const buildingWidth = canvas.canvas.width - buildingLeft;
  const perch = placed.tag ?? placed.logo;
  const emilia = isWide
    ? standingOn(buildingLeft + buildingWidth * 0.72, buildingTop + 6, 230)
    : standingOn(
        perch.left + perch.width - (placed.tag ? perch.height * 1.1 : 60),
        perch.top + (placed.tag ? 2 : 6),
        limits.emilia,
      );
  return {
    ...canvas,
    masthead: placed,
    headline: centered(headline, startOf("headline")),
    lead: lead && centered(lead, startOf("lead")),
    facts: facts.height > 0 ? facts.at(safe.left, startOf("facts")) : [],
    pill: hasPill
      ? huggedCard(
          fields,
          { left: safe.left, top: startOf("pill"), width, height: PILL.height },
          legible(PILL.label, scale),
          "center",
        )
      : null,
    emilia,
    buildingTop,
  };
}

function building({ brand }: TemplateInput, layout: CallLayout): string {
  if (!layout.isWide) return whiteGalleries(brand, layout, layout.buildingTop);
  const { canvas, safe, buildingTop: top } = layout;
  const left = safe.left + safe.width * 0.54 + 60;
  const width = canvas.width - left - 20;
  const asset = need(brand.library.illustrations, "gallery2", brand.library);
  return img(brand, asset, { left, top, width, height: width / BUILDING_RATIO }, "gallery-0");
}

function fact({ box, figure: value, label }: CallFact, index: number): string {
  return `<div class="fact" style="${at(box)};animation-delay:${900 + index * 150}ms"><div class="fact-figure">${textBlock(`fact${index + 1}`, value)}</div><div class="fact-label">${textBlock(`fact${index + 1}-label`, label)}</div></div>`;
}

function styles(): string {
  return `${MASTHEAD_CSS}
      ${OPEN_WORDS_CSS}
      ${ADDRESS_CSS}
      #stage { color: ${shade("navy")}; text-align: center; }
      #pill { background: ${shade("navy")}; }
      #headline { line-height: ${LINE.headline}; }
      #lead { line-height: ${LINE.lead}; }
      .fact { display: flex; flex-direction: column; align-items: center; gap: 6px; }
      .fact-figure { font-family: Arvo, serif; font-weight: 700; line-height: ${LINE.figure}; white-space: nowrap; }
      .fact-label { font-weight: 600; line-height: ${LINE.label}; letter-spacing: ${LABEL_SPACING}em; }
      ${ENTRANCES}
      #headline { animation: pop 700ms ${POP} 300ms both; }
      #lead { animation: rise 700ms ${EASE_OUT} 600ms both; }
      .fact { animation: rise 700ms ${EASE_OUT} both; }
      #pill { animation: rise 700ms ${EASE_OUT} 1.3s both; }
      #logo { animation: fall 700ms ${EASE_OUT} both; }
      #edition { animation: slide 700ms ${EASE_OUT} 200ms both; }
      #emiliaKick { animation: perch 800ms ${POP} 900ms both; }
      #emiliaKick-art { transform-origin: ${EMILIA_FOOT * 100}% 100%; animation: sway 2s ease-in-out 2s 2; }
      ${exitAndKeyframes(7.2)}`;
}

function composeCall(input: TemplateInput): string {
  const { format, fields, brand } = input;
  const layout = callLayout(format, fields);
  const { headline, lead, pill } = layout;
  const stage = `${building(input, layout)}
      ${mastheadHtml(brand, fields.edition, layout.masthead)}
      ${figure(brand, "characters", "emiliaKick", layout.emilia)}
      ${textBlock("headline", headline.fitted, headline)}
      ${lead ? textBlock("lead", lead.fitted, lead) : ""}
      ${layout.facts.map((each, index) => fact(each, index)).join("\n      ")}
      ${pill ? addressCard(fields, pill, { labelSize: legible(PILL.label, layout.scale) }) : ""}`;
  return sceneDocument(input, layout, { seconds: DURATION, sky: OPEN_SKY, css: styles(), stage });
}
