import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { paintedAt } from "../blocks/cast.js";
import { type Box, need } from "../blocks/poster.js";
import { GALLERY_RATIO, gallery, groundOf, OPENING, pavement, shadows } from "../blocks/setting.js";
import {
  arrives,
  besideLogo,
  bottomOf,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  linkItems,
  moves,
  picture,
  rightOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  sheetDocument,
  stack,
  type Words,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: how much is left until something. Emilia, enormous, looks over the galleries of the
 * Marina, and the others wait at the window.
 */
export const countdownTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.countdown,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: { before: "Faltan", number: "30", after: "días", date: "26-28 febrero 2027" },
  compose: (input) => sheetDocument(input, countdownSheet(input)),
};

/** Of her drawing: the head and the neck, which is all that shows over the roof. */
const HEAD: Box = { left: 0.33, top: 0, width: 0.45, height: 0.16 };
const NECK: Box = { left: 0.31, top: 0.16, width: 0.44, height: 0.09 };

/** How much of her has to show for a face, and the most that still is a neck. */
const BEAK_END = 0.135;
const NECK_END = 0.235;

/** The width of her head and where it starts, as shares of the piece, and how high the house is. */
const LOOK = {
  wide: { head: 0.25, left: 0.7, house: 270 },
  square: { head: 0.33, left: 0.62, house: 250 },
  post: { head: 0.43, left: 0.52, house: 345 },
  tall: { head: 0.46, left: 0.49, house: 440 },
} as const;

/** She stands behind the house, so what is under the roof is not drawn. */
function looking(input: TemplateInput, { format, shape, area }: Frame, roof: number): Drawing {
  const { library } = input.brand;
  const emilia = need(library.characters, "emilia", library);
  const look = LOOK[shape];
  const width = (look.head * format.width) / HEAD.width;
  const height = (width * emilia.height) / emilia.width;
  const sky = roof - area.top;
  const shown =
    shape === "wide"
      ? Math.min(NECK_END * height, sky)
      : Math.min(NECK_END * height, Math.max(BEAK_END * height, sky * 0.44));
  return picture(input, emilia, {
    id: "emilia",
    box: { left: look.left * format.width - HEAD.left * width, top: roof - shown, width, height },
    solid: [HEAD, NECK],
  });
}

const WAITING = [
  ["octopus", "octopus", 1],
  ["scallop", "scallop", 0.72],
  ["crab", "crabLaptop", 1.12],
] as const;

/** The ones who wait look out of the open window of the house. */
function atWindow(input: TemplateInput, house: Box, floor: number): Drawing[] {
  const whole = house.width * GALLERY_RATIO;
  const left = house.left + OPENING.left * house.width;
  const width = OPENING.width * house.width;
  const top = house.top + OPENING.top * whole;
  const sill = Math.min(top + OPENING.height * whole, floor);
  const room = Math.min(sill - top, width * 0.72) * 0.8;
  return WAITING.slice(0, 2).map(([id, slot, share], index) =>
    paintedAt(input, id, ["characters", slot], {
      ...{ x: left + width * (index === 0 ? 0.31 : 0.75), ground: sill, height: room * share },
    }),
  );
}

/** In a wide piece the window is under the street, so they wait in front of the house. */
function onStreet(
  input: TemplateInput,
  { format, unit }: Frame,
  { from, ground }: { from: number; ground: number },
): Drawing[] {
  const room = format.width - 40 * unit - from;
  const cast = WAITING.slice(0, Math.floor(room / (176 * unit)));
  const step = Math.min(250 * unit, room / cast.length);
  return cast.map(([id, slot, share], index) =>
    paintedAt(input, id, ["characters", slot], {
      x: from + (index + 0.5) * step,
      ground,
      height: 178 * share * unit,
    }),
  );
}

const LARGEST = { wide: 470, square: 400, post: 560, tall: 560 } as const;

export function countdownSheet(input: TemplateInput): Sheet {
  const { fields } = input;
  const frame = frameOf(input);
  const { area, shape, unit, format } = frame;
  const isWide = shape === "wide";
  const look = LOOK[shape];
  const facts: StackItem[] = [
    { id: "place", text: fields.place, face: "text", max: 30, lines: 3 },
    { id: "edition", text: fields.edition, face: "text", max: 30, lines: 1, gap: 12 },
    ...linkItems(fields, { max: 36, gap: 16 }),
  ];
  const details = besideLogo(frame, facts, { rises: 230 });
  const { line, stand } = groundOf(frame);
  const floor = Math.min(line, ...details.map(({ box }) => box.top - 40 * unit));
  const roof = floor - look.house * unit;
  const emilia = looking(input, frame, roof);
  const headLeft = emilia.box.left + HEAD.left * emilia.box.width;

  const house = gallery(input, "house", { left: -10, top: roof, width: format.width + 20 }, floor, {
    front: shade("paper"),
    wall: shade("seaFront"),
    line: shade("navy"),
  });
  const street = isWide
    ? onStreet(input, frame, {
        from: Math.max(0.47 * format.width, ...details.map(({ box }) => rightOf(box) + 24 * unit)),
        ground: stand - (line - floor),
      })
    : [];
  const waiting = isWide ? street : atWindow(input, house.box, floor);

  const words = isWide ? inLine() : shape === "square" ? besideHead() : overHead();
  function besideHead(): Words[] {
    const width = headLeft - area.left - 30 * unit;
    return stack(frame, { ...area, width, height: roof - area.top - 34 * unit }, [
      { id: "before", text: fields.before, max: 72, lines: 1 },
      { id: "number", text: fields.number, max: LARGEST.square, lines: 1, grows: true, gap: 34 },
      { id: "after", text: fields.after, max: 120, lines: 2, gap: 40 },
      { id: "date", text: fields.date, face: "text", max: 44, lines: 3, gap: 30 },
    ]);
  }

  /** The number and what it counts, side by side, and the day under them. */
  function inLine(): Words[] {
    const box = {
      ...area,
      width: headLeft - area.left - 44 * unit,
      height: roof - area.top - 30 * unit,
    };
    const over = stack(frame, { ...box, height: box.height * 0.24 }, [
      { id: "before", text: fields.before, max: 84, lines: 1 },
    ]);
    const start = over.length > 0 ? endOf(over, box.top) + 28 * unit : box.top;
    const under = stack(frame, { ...box, top: 0 }, [
      { id: "date", text: fields.date, face: "text", max: 44, lines: 1 },
    ]);
    const deep = under[0]?.box.height ?? 0;
    const height = bottomOf(box) - start - (deep ? deep + 34 * unit : 0);
    const [number] = stack(frame, { ...box, top: start, width: box.width * 0.62, height }, [
      { id: "number", text: fields.number, max: LARGEST.wide, lines: 1, grows: true },
    ]) as [Words];
    const left = rightOf(number.box) + 36 * unit;
    const [after] = stack(frame, { ...box, left, top: 0, width: rightOf(box) - left }, [
      { id: "after", text: fields.after, max: 170, lines: 1 },
    ]) as [Words];
    // Both stand on the same line, whatever hangs under it.
    after.box.top = number.box.top + number.box.height - after.size * 0.74;
    for (const block of under) block.box.top = bottomOf(box) - deep;
    return [...over, number, after, ...under];
  }

  /** Over her head the number, and beside it what it counts. */
  function overHead(): Words[] {
    const over = stack(
      frame,
      { ...area, height: emilia.box.top - area.top - 24 * unit },
      [
        { id: "before", text: fields.before, max: 88, lines: 1 },
        { id: "number", text: fields.number, max: LARGEST[shape], lines: 1, grows: true, gap: 34 },
      ],
      shape === "tall" ? "bottom" : "top",
    );
    const number = over.at(-1) as Words;
    // What it counts never outweighs the number.
    const largest = Math.min(170, (number.size * 0.72) / frame.type);
    const start = endOf(over, area.top) + 40 * unit;
    const column = { ...area, top: start, width: headLeft - area.left - 36 * unit };
    return [
      ...over,
      ...stack(frame, { ...column, height: roof - start - 34 * unit }, [
        { id: "after", text: fields.after, max: largest, lines: 2, grows: true },
        { id: "date", text: fields.date, face: "text", max: 44, lines: 3, gap: 30 },
      ]),
    ];
  }

  return {
    ...{ color: "sky", ground: "navy", frame },
    blocks: [
      emilia,
      house,
      ...(isWide ? [] : waiting),
      pavement(frame, floor, shade("navy")),
      shadows(frame, street, 0.6),
      ...street,
      ...words,
      ...details.map(
        (block) => ({ ...block, color: block.id === "cta" ? "yellow" : "paper" }) as Words,
      ),
    ],
    motion: [
      arrives("emilia", `translateY(${Math.round(roof - emilia.box.top)}px)`, {
        ...{ at: 500, lasts: 1300 },
      }),
      ...waiting.map(({ id }, index) =>
        moves(id, "waits", "0%, 100% { transform: none; } 50% { transform: translateY(-9%); }", {
          ...{ at: 1900 + index * 220, lasts: 700, turns: 4, easing: "ease-in-out" },
        }),
      ),
    ].join("\n      "),
  };
}
