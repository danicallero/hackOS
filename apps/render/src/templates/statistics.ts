import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Language } from "@hackos/shared/locale";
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
  whiteGalleries,
} from "../blocks/open-air.js";
import { at, type Box, legible, OPEN_SKY, px } from "../blocks/poster.js";
import { type Canvas, type Fitted, fitText, sceneDocument, textBlock } from "../blocks/scene.js";
import { textWidth } from "../blocks/text-fit.js";
import { shade } from "../brand/shades.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 9;

/**
 * #1420: a few quantities compared with bars, as in where people come from. The bars keep the
 * proportion of the values, so a small one looks small; `information` is for points that are
 * read, with a figure each that is not compared.
 */
export const statisticsTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.statistics,
  durationSeconds: DURATION,
  stillAtSeconds: 5.5,
  sampleFields: {
    headline: "¿De dónde venís?",
    bar1: "Universidade da Coruña",
    bar1Value: "315",
    bar2: "Santiago de Compostela",
    bar2Value: "132",
    bar3: "Universidade de Vigo",
    bar3Value: "64",
    bar4: "Universidad de Deusto",
    bar4Value: "34",
    lead: "Participantes del HackUDC 2026",
    edition: "5ª edición",
  },
  compose: composeStatistics,
};

const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const LINE = { headline: 1.12, lead: 1.32, label: 1.15 };
const TONE: FlatTone = { ink: shade("navy"), fill: shade("paper"), ground: shade("skyPlain") };
const VALUE_GAP = 18;

export interface Bar {
  /** Of the field it comes from. */
  slot: number;
  label: Box & { fitted: Fitted };
  bar: Box;
  value: { text: string; size: number; left: number; width: number };
  isLargest: boolean;
}

export interface StatisticsLayout extends Canvas {
  isWide: boolean;
  masthead: Masthead;
  headline: Box & { fitted: Fitted };
  lead: (Box & { fitted: Fitted }) | null;
  emilia: Box;
  bars: Bar[];
  /** The bars and their labels. */
  chart: Box;
  galleriesTop: number;
}

interface Given {
  slot: number;
  label: string;
  value: number | null;
  text: string;
}

function givenIn(fields: Record<string, string>, locale: Language): Given[] {
  const digits = new Intl.NumberFormat(locale, { useGrouping: "always" });
  return SLOTS.map((slot) => {
    const value = fields[`bar${slot}Value`];
    const text = value ? `${digits.format(Number(value))}${unitOf(fields)}` : "";
    return { slot, label: fields[`bar${slot}`] ?? "", value: value ? Number(value) : null, text };
  }).filter(({ label, value }) => label || value !== null);
}

/** A sign goes with its number, as in 40 %; a word would too. */
const unitOf = ({ unit }: Record<string, string>) => (unit ? `\u00a0${unit}` : "");

/** The label beside its bar or over it, whichever sets the labels larger. */
function barsIn(given: readonly Given[], area: Box, scale: number): Bar[] {
  const step = area.height / given.length;
  const smallest = legible(0, scale);
  const labelsAt = (isBeside: boolean) => {
    const room = isBeside
      ? { width: area.width * 0.4, height: step * 0.86, lines: 2 }
      : { width: area.width, height: step * 0.42, lines: 1 };
    const sized = (label: string, max: number) =>
      fitText("interSemibold", label, { max, line: LINE.label, ...room });
    const size = Math.min(...given.map(({ label }) => sized(label, 42).size));
    return { isBeside, size, labels: given.map(({ label }) => sized(label, size)) };
  };
  const [beside, over] = [labelsAt(true), labelsAt(false)];
  const { isBeside, size, labels } = beside.size >= Math.min(over.size, 34) ? beside : over;
  const words = isBeside
    ? Math.max(...given.map(({ label }, index) => widthOf(label, labels[index]))) + 28
    : 0;
  const thickness = Math.min(isBeside ? step * 0.62 : step * 0.38, 92);
  const valueSize = Math.max(Math.min(thickness * 0.94, 60), smallest);
  const values = given.map(({ text }) => textWidth("arvoBold", text) * valueSize + 4);
  const largest = Math.max(1, ...given.map(({ value }) => value ?? 0));
  const longest = area.width - words - VALUE_GAP - Math.max(...values);
  return given.map(({ slot, value, text }, index) => {
    const label = labels[index] ?? { text: "", size, lines: 0, width: 0, height: 0 };
    const top = area.top + index * step;
    const labelHeight = isBeside ? 0 : size * LINE.label + 6;
    const barTop = top + (step - labelHeight - thickness) / 2 + labelHeight;
    const width = value === null ? 0 : Math.max(6, (value / largest) * longest);
    return {
      slot,
      label: {
        left: area.left,
        top: isBeside ? top + (step - label.height) / 2 : barTop - labelHeight,
        width: widthOf(given[index]?.label ?? "", label),
        height: label.height,
        fitted: label,
      },
      bar: { left: area.left + words, top: barTop, width, height: thickness },
      value: {
        text,
        size: valueSize,
        left: area.left + words + width + VALUE_GAP,
        width: values[index] ?? 0,
      },
      isLargest: value === largest,
    };
  });
}

const widthOf = (text: string, fitted: Fitted | undefined) =>
  !fitted || fitted.lines > 1
    ? (fitted?.width ?? 0)
    : textWidth("interSemibold", text) * fitted.size;

const emiliaAt = (left: number, floor: number, height: number): Box => ({
  left,
  top: floor - height * FLAT_FEET,
  width: height * FLAT_RATIO,
  height,
});

/** The words and Emilia on the left, the chart as tall as the piece on the right. */
function wideBlocks(fields: Record<string, string>, { safe, scale }: Canvas, count: number) {
  const width = safe.width * 0.38;
  const top = masthead(fields.edition, { left: safe.left, top: safe.top, width });
  const headline = fitText("arvoBold", fields.headline ?? "", {
    max: 92,
    width,
    height: 230,
    line: LINE.headline,
  });
  const headlineTop = safe.top + top.box.height + 44;
  const lead = fields.lead
    ? fitText("interSemibold", fields.lead, {
        max: Math.max(34, legible(0, scale)),
        width,
        height: 128,
        line: LINE.lead,
      })
    : null;
  const leadTop = headlineTop + headline.height + 22;
  const under = leadTop + (lead?.height ?? 0) + 16;
  const floor = safe.top + safe.height;
  const height = Math.min((floor - under) / FLAT_FEET, (width * 0.9) / FLAT_RATIO);
  const chartHeight = Math.min(safe.height, count * 220);
  return {
    masthead: top,
    headline: boxed(headline, safe.left, headlineTop),
    lead: lead && boxed(lead, safe.left, leadTop),
    emilia: emiliaAt(safe.left - height * 0.06, floor, height),
    chart: {
      left: safe.left + width + 70,
      top: safe.top + (safe.height - chartHeight) / 2,
      width: safe.width - width - 70,
      height: chartHeight,
    },
  };
}

/** The words with Emilia beside them, and the chart across the piece. */
function stackBlocks(
  fields: Record<string, string>,
  { safe, canvas, scale }: Canvas,
  count: number,
) {
  const isShort = safe.height < 1000;
  const height = isShort ? 230 : 300;
  const width = safe.width - height * FLAT_RATIO - 20;
  const top = masthead(fields.edition, {
    left: safe.left,
    top: safe.top,
    width: Math.min(width, 560),
  });
  const headlineTop = safe.top + top.box.height + (isShort ? 30 : 48);
  const headline = fitText("arvoBold", fields.headline ?? "", {
    max: 92,
    width,
    height: isShort ? 150 : 220,
    line: LINE.headline,
    lines: 3,
  });
  const floor = Math.max(headlineTop + headline.height, safe.top + height * FLAT_FEET);
  const lead = fields.lead
    ? fitText("interRegular", fields.lead, {
        max: Math.max(32, legible(0, scale)),
        width: safe.width,
        height: 88,
        line: LINE.lead,
      })
    : null;
  const chartTop = floor + (isShort ? 18 : 34);
  const bottom = safe.top + safe.height;
  const room = bottom - chartTop - (lead ? lead.height + 24 : 0);
  const chartHeight = Math.min(room, count * (safe.height > 1250 ? 250 : 190));
  const leadTop = chartTop + chartHeight + 24;
  return {
    masthead: top,
    headline: boxed(headline, safe.left, headlineTop),
    lead: lead && boxed(lead, safe.left, leadTop),
    emilia: emiliaAt(safe.left + safe.width - height * FLAT_RATIO, floor, height),
    chart: { left: safe.left, top: chartTop, width: safe.width, height: chartHeight },
    under: Math.min(canvas.height, leadTop + (lead ? lead.height + 24 : 0)),
  };
}

const boxed = (fitted: Fitted, left: number, top: number) => ({
  left,
  top,
  width: fitted.width,
  height: fitted.height,
  fitted,
});

export function statisticsLayout(
  format: CampaignFormat,
  fields: Record<string, string>,
  locale: Language,
): StatisticsLayout {
  const canvas = openCanvas(format);
  const given = givenIn(fields, locale);
  const { under, ...blocks } = canvas.isWide
    ? { ...wideBlocks(fields, canvas, given.length), under: canvas.canvas.height }
    : stackBlocks(fields, canvas, given.length);
  return {
    ...canvas,
    ...blocks,
    bars: barsIn(given, blocks.chart, canvas.scale),
    galleriesTop: Math.max(under, canvas.canvas.height - galleriesHeight(canvas)),
  };
}

function row({ slot, label, bar, value, isLargest }: Bar, index: number): string {
  const delay = 700 + index * 130;
  return `<div class="label" style="left:${px(label.left)};top:${px(label.top)};animation-delay:${delay - 200}ms">${textBlock(`bar${slot}`, label.fitted)}</div>
      <div class="bar${isLargest ? " largest" : ""}" style="${at(bar)};animation-delay:${delay}ms"></div>
      <div class="value" style="left:${px(value.left)};top:${px(bar.top)};height:${px(bar.height)};font-size:${px(value.size)};animation-delay:${delay + 500}ms">${escapeHtml(value.text)}</div>`;
}

function composeStatistics(input: TemplateInput): string {
  const { format, fields, brand, locale } = input;
  const layout = statisticsLayout(format, fields, locale);
  const { headline, lead } = layout;
  const css = `${MASTHEAD_CSS}
      ${OPEN_WORDS_CSS}
      ${FLAT_CSS}
      #stage { color: ${shade("navy")}; }
      #headline { line-height: ${LINE.headline}; }
      #lead { line-height: ${LINE.lead}; }
      .label { font-weight: 600; line-height: ${LINE.label}; }
      .bar { background: ${shade("navy")}; border-radius: 0 12px 12px 0; transform-origin: 0 50%; }
      .value { display: flex; align-items: center; font-family: Arvo, serif; font-weight: 700; line-height: 1; white-space: nowrap; }
      .bar.largest { background: ${shade("red")}; }
      ${ENTRANCES}
      #logo { animation: fall 700ms ${EASE_OUT} both; }
      #edition { animation: slide 700ms ${EASE_OUT} 200ms both; }
      #headline { animation: pop 700ms ${POP} 300ms both; transform-origin: 0 50%; }
      #emilia { animation: perch 800ms ${POP} 300ms both; }
      .label, .value { animation: fade 400ms linear both; }
      .bar { animation: grow 900ms ${EASE_OUT} both; }
      @keyframes grow { from { transform: scaleX(0); } to { transform: none; } }
      ${flatMotionCss(brand.library, [{ id: "emilia", name: "chart", start: 1 }])}
      ${exitAndKeyframes(8.2)}`;
  const stage = `${layout.isWide ? "" : whiteGalleries(brand, layout, layout.galleriesTop)}
      ${mastheadHtml(brand, fields.edition, layout.masthead)}
      ${flatEmilia(brand.library, "chart", layout.emilia, { id: "emilia", tone: TONE })}
      ${textBlock("headline", headline.fitted, headline)}
      ${lead ? textBlock("lead", lead.fitted, lead) : ""}
      ${layout.bars.map((bar, index) => row(bar, index)).join("\n      ")}`;
  return sceneDocument(input, layout, { seconds: DURATION, sky: OPEN_SKY, css, stage });
}
