import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { Language } from "@hackos/shared/locale";
import { EASE_OUT } from "../blocks/motion.js";
import { type Box, SMALLEST_TEXT } from "../blocks/poster.js";
import {
  type Block,
  besideLogo,
  bottomOf,
  endOf,
  type Frame,
  frameOf,
  moved,
  rightOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  slab,
  stack,
  type Words,
  words,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: two to eight quantities compared. The bars come out of the edge of the piece. */
export const statisticsTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.statistics,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "De dónde venimos",
    ...{ bar1: "Universidade da Coruña", bar1Value: "315" },
    ...{ bar2: "Santiago de Compostela", bar2Value: "82" },
    ...{ bar3: "Universidade de Vigo", bar3Value: "54" },
    ...{ bar4: "Deusto", bar4Value: "14" },
  },
  compose: (input) => sheetDocument(input, statisticsSheet(input)),
};

const LOCALES: Record<Language, string> = { es: "es-ES", gl: "gl-ES", en: "en-GB" };

interface Quantity {
  label: string;
  value: number;
  written: string;
}

export function quantitiesIn({ fields, locale }: Pick<TemplateInput, "fields" | "locale">) {
  const format = new Intl.NumberFormat(LOCALES[locale], { useGrouping: "always" });
  return [1, 2, 3, 4, 5, 6, 7, 8].flatMap((index): Quantity[] => {
    const label = fields[`bar${index}`];
    const value = Number(fields[`bar${index}Value`] ?? 0);
    if (!label) return [];
    const unit = fields.unit === "%" ? "\u00a0%" : (fields.unit ?? "");
    return [{ label, value, written: value ? `${format.format(value)}${unit}` : "" }];
  });
}

interface Row {
  index: number;
  top: number;
  row: number;
  /** Of the largest quantity. */
  share: number;
}

const INSET = 28;

function barOf({ body, unit }: Frame, { index, share }: Row, top: number, height: number) {
  const width = Math.max(8 * unit, body.left + body.width * share);
  const box = { left: 0, top, width, height };
  return { box, block: slab(`bar${index}`, box, share === 1 ? "yellow" : "sky") };
}

/** Its figure inside the end of the bar, or after it when the bar is too short. */
function figureOf({ body, unit }: Frame, written: string, index: number, bar: Box): Words {
  const figure = words(
    `value${index}`,
    written,
    { ...body, height: Number.POSITIVE_INFINITY },
    { max: Math.max(SMALLEST_TEXT, bar.height * 0.66), lines: 1 },
  );
  const inset = INSET * unit;
  const isInside = bar.width - body.left > figure.box.width + inset;
  return {
    ...moved(figure, {
      left: isInside ? rightOf(bar) - inset - figure.box.width : rightOf(bar) + inset,
      top: bar.top + (bar.height - figure.box.height) / 2,
    }),
    color: isInside ? "navy" : "paper",
  };
}

function underLabel(frame: Frame, { label, value, written }: Quantity, place: Row): Block[] {
  const { body, type } = frame;
  const { index, top, row } = place;
  const max = Math.max(SMALLEST_TEXT, Math.min(38 * type, row * 0.3));
  const name = words(
    `label${index}`,
    label,
    { ...body, top, height: max },
    { face: "text", max, lines: 1 },
  );
  if (!value) return [name];
  const thick = Math.min(row * 0.84 - max * 1.15, 170 * type);
  const { box, block } = barOf(frame, place, top + max * 1.15, thick);
  return [block, name, figureOf(frame, written, index, box)];
}

/** A landscape piece has the width for a label beside its bar, and not the height for one over it. */
function besideBar(frame: Frame, { label, value, written }: Quantity, place: Row): Block[] {
  const { body, unit, type } = frame;
  const { index, top, row } = place;
  const { box, block } = barOf(frame, place, top, Math.min(row * 0.8, 170 * type));
  const bar = value ? { ...box, block } : { ...box, width: 0, block: null };
  const figure = value ? figureOf(frame, written, index, box) : null;
  const inset = INSET * unit;
  const inside = {
    left: body.left,
    width: (figure && figure.color === "navy" ? figure.box.left : body.left) - inset - body.left,
  };
  const start = figure ? Math.max(rightOf(bar), rightOf(figure.box)) + inset : body.left;
  const outside = { left: start, width: rightOf(body) - start };
  const max = Math.max(SMALLEST_TEXT, Math.min(44 * type, bar.height * 0.58));
  const name = (room: { left: number; width: number }) =>
    words(
      `label${index}`,
      label,
      { ...room, top, height: Number.POSITIVE_INFINITY },
      { face: "text", max, lines: 1 },
    );
  const [roomy, isInside] =
    outside.width >= inside.width ? [name(outside), false] : [name(inside), true];
  return [
    ...(bar.block ? [bar.block] : []),
    ...(figure ? [figure] : []),
    {
      ...moved(roomy, { top: bar.top + (bar.height - roomy.box.height) / 2 }),
      color: isInside ? "navy" : "paper",
    },
  ];
}

export function statisticsSheet(input: TemplateInput): Sheet {
  const { fields } = input;
  const frame = frameOf(input);
  const { body, shape, unit } = frame;
  const isWide = shape === "wide";
  const says = stack(frame, { ...body, height: body.height * (isWide ? 0.3 : 0.32) }, [
    { id: "headline", text: fields.headline, max: isWide ? 104 : 130, lines: isWide ? 1 : 3 },
    { id: "lead", text: fields.lead, face: "text", max: 34, lines: 3, gap: 32 },
  ]);
  const quantities = quantitiesIn(input);
  const top = endOf(says, body.top) + 60 * unit;
  const row = (bottomOf(body) - top) / quantities.length;
  const largest = Math.max(...quantities.map(({ value }) => value), 1);
  const blocks = quantities.flatMap((quantity, index) =>
    (isWide ? besideBar : underLabel)(frame, quantity, {
      index: index + 1,
      top: top + index * row,
      row,
      share: quantity.value / largest,
    }),
  );
  return {
    color: "navy",
    frame,
    blocks: [
      ...blocks,
      ...says,
      ...besideLogo(frame, [
        { id: "edition", text: fields.edition, face: "text", max: 30, lines: 1 },
      ]),
    ],
    motion: `[id^="bar"] { transform-origin: 0 50%; animation: grow 1100ms ${EASE_OUT} 300ms both; }
      @keyframes grow { from { transform: scaleX(0); } to { transform: none; } }`,
  };
}
