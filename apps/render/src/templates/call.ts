import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { paintedAt } from "../blocks/cast.js";
import { type Box, need } from "../blocks/poster.js";
import { drifts, groundOf, pavement, shadows, wave } from "../blocks/setting.js";
import {
  type Drawing,
  type Frame,
  frameOf,
  linkItems,
  moves,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  setting,
  shareOf,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: a call for people. Everyone is already at the desk, set up on the beach, and one chair is
 * empty: the one of whoever reads it.
 */
export const callTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.call,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "Buscamos mentores",
    lead: "Échale una mano a quien empieza.",
    cta: "hackudc.com/mentores",
  },
  compose: (input) => sheetDocument(input, callSheet(input)),
};

/** Where the desk is across the piece, its height, and the middle and the height of Emilia. */
const PLACES = {
  wide: { left: 0.44, right: 0.845, desk: 190, emilia: 0.912, height: 540 },
  square: { left: 0.09, right: 0.765, desk: 150, emilia: 0.875, height: 430 },
  post: { left: 0.04, right: 0.77, desk: 186, emilia: 0.885, height: 520 },
  tall: { left: 0.04, right: 0.77, desk: 220, emilia: 0.885, height: 640 },
} as const;

/** How high over the desk the ones who sit at it are. */
const HEADS = { wide: 184, square: 168, post: 214, tall: 236 } as const;

const factItems = (fields: Readonly<Record<string, string>>, index: number): StackItem[] => [
  { id: `fact${index}`, text: fields[`fact${index}`], max: 66, lines: 1, color: "yellow" },
  {
    ...{ id: `fact${index}-label`, text: fields[`fact${index}Label`], face: "text" },
    ...{ max: 26, lines: 2, gap: 14, color: "paper" },
  },
];

/** What is written on the desk: the figures of the call, or where to answer it. */
function onDesk(frame: Frame, fields: Readonly<Record<string, string>>, desk: Box) {
  const { unit } = frame;
  const left = Math.max(desk.left + 30 * unit, frame.area.left);
  const inner = {
    left,
    top: desk.top + 44 * unit,
    width: desk.left + desk.width - 30 * unit - left,
    height: desk.height - 66 * unit,
  };
  const columns = [1, 2, 3].map((index) => factItems(fields, index));
  const filled = columns.filter((items) => items.some(({ text }) => text));
  if (filled.length === 0) {
    const link = linkItems(fields, { max: 62, gap: 0 }).map(
      (item): StackItem => ({ ...item, color: item.id === "cta" ? "yellow" : "paper" }),
    );
    return { hasLink: true, words: stack(frame, inner, link, "middle") };
  }
  const each = inner.width / filled.length;
  const words = filled.flatMap((items, index) =>
    stack(
      frame,
      { ...inner, left: inner.left + index * each, width: each - 12 * unit },
      items,
      "middle",
    ),
  );
  return { hasLink: false, words };
}

const CHAIR = 150;

/** The desk and, behind it, the chair that nobody has taken yet. */
function furniture({ format, unit }: Frame, desk: Box, chair: number) {
  const { left, top, width, height } = desk;
  const stands = [{ x: left + width / 2, y: top + height, reach: width * 0.52 }];
  const [wide, high] = [CHAIR * unit, 190 * unit];
  const x = chair - wide / 2;
  const y = top - high;
  const slots = [0.3, 0.52].map(
    (share) =>
      `<rect x="${x + wide * 0.18}" y="${y + high * share}" width="${wide * 0.64}" height="${high * 0.1}" rx="${6 * unit}" fill="${shade("redFold")}" stroke="none"/>`,
  );
  const line = `stroke="${shade("ink")}" stroke-width="${4 * unit}"`;
  return {
    chair: setting(
      "chair",
      format,
      `<path d="M${x} ${top + 20 * unit}L${x + 10 * unit} ${y + 34 * unit}Q${x + 14 * unit} ${y} ${x + 48 * unit} ${y}H${x + wide - 48 * unit}Q${x + wide - 14 * unit} ${y} ${x + wide - 10 * unit} ${y + 34 * unit}L${x + wide} ${top + 20 * unit}z" fill="${shade("red")}" ${line}/>${slots.join("")}`,
    ),
    desk: {
      ...setting(
        "desk",
        format,
        `<rect x="${left + 14 * unit}" y="${top}" width="${width - 28 * unit}" height="${height}" fill="${shade("navy")}" ${line}/><rect x="${left}" y="${top - 6 * unit}" width="${width}" height="${28 * unit}" rx="${9 * unit}" fill="${shade("seaFront")}" ${line}/>`,
      ),
      stands,
      role: "mark" as const,
      solid: [shareOf(format, desk)],
    },
  };
}

/** Who sits at the desk, and the place of the chair, which stays empty. */
const SEATS = [
  { id: "octopus", slot: "octopus", high: 1.08, sunk: 0.24 },
  null,
  { id: "crab", slot: "crabLaptop", high: 1.16, sunk: 0.22 },
  { id: "scallop", slot: "scallop", high: 0.74, sunk: 0.08 },
] as const;

/** Side by side with the same room between them, so that nobody covers the empty chair. */
function seated(input: TemplateInput, desk: Box, unit: number, highest: number) {
  const { library } = input.brand;
  const ratios = SEATS.map((seat) => {
    if (!seat) return 0;
    const { width, height } = need(library.characters, seat.slot, library);
    return (seat.high * width) / height;
  });
  const all = ratios.reduce((sum, ratio) => sum + ratio, 0);
  const least = 10 * unit;
  const room = desk.width - CHAIR * unit;
  const size = Math.min(highest, (room - least * (SEATS.length + 1)) / all);
  const gap = (room - size * all) / (SEATS.length + 1);
  let free = 0;
  let left = desk.left + gap;
  const friends = SEATS.flatMap((seat, index) => {
    const width = (ratios[index] ?? 0) * size || CHAIR * unit;
    const x = left + width / 2;
    left += width + gap;
    if (!seat) {
      free = x;
      return [];
    }
    const { id, slot, high, sunk } = seat;
    const height = high * size;
    return [
      paintedAt(
        input,
        id,
        ["characters", slot],
        { x, ground: desk.top + height * sunk, height },
        { solid: [{ left: 0, top: 0, width: 1, height: 1 - sunk }] },
      ),
    ];
  });
  return { friends, free };
}

export function callSheet(input: TemplateInput): Sheet {
  const { fields, format } = input;
  const frame = frameOf(input);
  const { area, shape, unit } = frame;
  const isWide = shape === "wide";
  const place = PLACES[shape];
  const { line, stand } = groundOf(frame);
  const across = (share: number) => share * format.width;
  const desk: Box = {
    left: across(place.left),
    top: stand - place.desk * unit,
    width: across(place.right - place.left),
    height: place.desk * unit,
  };
  const heads = desk.top - (HEADS[shape] + 26) * unit;
  const written = onDesk(frame, fields, desk);
  const says: StackItem[] = [
    { id: "edition", text: fields.edition, face: "text", max: 36, lines: 1 },
    { id: "headline", text: fields.headline, max: 190, lines: 4, grows: true, gap: 30 },
    { id: "lead", text: fields.lead, face: "text", max: 46, lines: 4, gap: 46 },
    ...(written.hasLink ? [] : linkItems(fields, { max: 44, gap: 32 })),
  ];
  const horizon = line - 118 * unit;
  const top = isWide ? horizon - 34 * unit : heads - 16 * unit;
  const box = {
    ...area,
    width: isWide ? desk.left - area.left - 40 * unit : area.width,
    height: top - area.top,
  };
  const words = stack(frame, box, says, "middle");

  const { friends, free } = seated(input, desk, unit, HEADS[shape] * unit);
  const { chair, desk: table } = furniture(frame, desk, free);
  const emilia = paintedAt(input, "emilia", ["characters", "emilia"], {
    ...{ x: across(place.emilia), ground: stand + 10 * unit },
    height: Math.min(
      place.height * unit,
      stand + 10 * unit - (isWide ? 60 * unit : top + 30 * unit),
    ),
  });
  const swims = isWide
    ? [
        paintedAt(input, "shrimp", ["characters", "shrimp"], {
          ...{ x: across(0.33), ground: line + 24 * unit, height: 128 * unit },
        }),
      ]
    : [];
  const length = 300 * unit;
  const drawn: Drawing[] = [
    wave("bay", format, { top: horizon, length, rise: 18 * unit, color: shade("seaMiddle") }),
    ...swims,
    wave("shore", format, {
      ...{ top: horizon + 74 * unit, length: length * 1.1, rise: 16 * unit },
      color: shade("skyPlain"),
    }),
    pavement(frame, line, shade("yellow")),
    shadows(frame, [emilia, table], 0.2),
    chair,
    ...friends,
    { ...table, touches: written.words.map(({ id }) => id) },
    emilia,
  ];
  return {
    ...{ color: "pale", ground: "yellow", frame },
    blocks: [...drawn, ...words, ...written.words],
    motion: [
      drifts(["bay", "shore"], length),
      moves("chair", "rises", "from { transform: scaleY(0); } to { transform: none; }", {
        ...{ at: 1300, lasts: 700, origin: `0 ${desk.top}px` },
      }),
      ...friends.map(({ id }, index) =>
        moves(id, "turns", "0%, 100% { transform: none; } 50% { transform: rotate(-5deg); }", {
          ...{ at: 2100 + index * 180, lasts: 800, turns: 3, easing: "ease-in-out" },
        }),
      ),
    ].join("\n      "),
  } satisfies Sheet;
}
