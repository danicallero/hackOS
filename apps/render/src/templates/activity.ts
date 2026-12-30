import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  CAST_CSS,
  edgeOf,
  emiliaAs,
  flatAt,
  flatSceneCss,
  rowOf,
  silhouetteOf,
} from "../blocks/cast.js";
import type { Box } from "../blocks/poster.js";
import { groundOf, pavement, shadows } from "../blocks/setting.js";
import {
  arrives,
  besideLogo,
  type Drawing,
  endOf,
  type Frame,
  frameOf,
  linkItems,
  moves,
  picture,
  rightOf,
  roomiest,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  setting,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: a workshop, talk or activity of the schedule. Emilia gives it on the stage, or its speaker
 * does, and the others are the audience.
 */
export const activityTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.activity,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    title: "Contenedores desde cero",
    speaker: "Ana Ferreiro",
    role: "Nimbora",
    time: "17:30",
    day: "Sábado 27",
    place: "Laboratorio 1.2",
  },
  compose: (input) => sheetDocument(input, activitySheet(input)),
};

/** How much of the width the time and place can take. */
const COLUMN = { wide: 0.5, square: 0.48, post: 0.46, tall: 0.46 } as const;

const titleItems = (fields: TemplateInput["fields"], max: number): StackItem[] => [
  { id: "kind", text: fields.kind, face: "text", max: 40, lines: 1 },
  { id: "title", text: fields.title, max, lines: 5, grows: true, gap: 30 },
  { id: "speaker", text: fields.speaker, max: 46, lines: 2, gap: 40 },
  { id: "role", text: fields.role, face: "text", max: 34, lines: 2, gap: 16 },
  { id: "lead", text: fields.lead, face: "text", max: 36, lines: 4, gap: 28 },
];

const whenItems = (fields: TemplateInput["fields"]): StackItem[] => [
  { id: "time", text: fields.time, max: 140, lines: 2, color: "red" },
  { id: "day", text: fields.day, max: 48, lines: 2, gap: 30 },
  { id: "place", text: fields.place, max: 48, lines: 3, gap: 14 },
  ...linkItems(fields, { max: 36, gap: 28 }),
];

/** Emilia and her board, in the units of the drawing. */
const VIEW: Box = { left: 22, top: -20, width: 108, height: 112 };
/** Her feet and the legs of the board. */
const CONTACTS = [
  [50, 24],
  [95, 17],
] as const;

/** How high the stage is, and how much of the one who speaks the audience can cover. */
const STAGE = { wide: 92, square: 88, post: 100, tall: 124 } as const;
const HEADS = { wide: 2.4, square: 2.5, post: 3, tall: 3.4 } as const;

function stage({ format, unit }: Frame, top: number, floor: number): Drawing {
  const { width } = format;
  const planks = Array.from({ length: Math.ceil(width / (150 * unit)) }, (_, index) => {
    const x = (index + 0.5) * 150 * unit;
    return `<path d="M${x} ${top + 24 * unit}V${floor}"/>`;
  });
  return setting(
    "stage",
    format,
    `<rect y="${top}" width="${width}" height="${floor - top}" fill="${shade("red")}"/><g stroke="${shade("redFold")}" stroke-width="${4 * unit}">${planks.join("")}</g><rect y="${top}" width="${width}" height="${24 * unit}" fill="${shade("redFold")}"/>`,
  );
}

/** Of the photo of a person: a narrow strip would cut the face. */
const PORTRAIT = 0.8;

export function activitySheet(input: TemplateInput): Sheet {
  const { fields, format, images } = input;
  const frame = frameOf(input);
  const { area, shape, unit } = frame;
  const isWide = shape === "wide";
  const details = besideLogo(frame, [
    { id: "edition", text: fields.edition, face: "text", max: 30, lines: 1, color: "paper" },
  ]);
  const { line } = groundOf(frame);
  const floor = line + (isWide ? 8 : 26) * unit;
  const top = floor - STAGE[shape] * unit;

  // Over the heads of the audience.
  const end = Math.min(top - 26 * unit, floor - 54 * HEADS[shape] * unit);
  const room = end - area.top;
  const title = stack(
    frame,
    isWide
      ? { ...area, width: area.width * 0.54, height: room * 0.56 }
      : { ...area, height: room * 0.5 },
    titleItems(fields, isWide ? 140 : 160),
  );
  const start = endOf(title, area.top) + 44 * unit;
  const column = area.width * COLUMN[shape];
  const when = stack(
    frame,
    { ...area, top: start, width: column, height: end - start },
    whenItems(fields),
    isWide ? "bottom" : "middle",
  );
  const left = isWide
    ? Math.max(area.left + area.width * 0.57, ...when.map(({ box }) => rightOf(box) + 30 * unit))
    : area.left + column + 24 * unit;
  const place = {
    left,
    top: isWide ? area.top * 0.7 : start - 10 * unit,
    width: format.width - left - 30 * unit,
    height: 0,
  };
  place.height = top + 8 * unit - place.top;
  const speaker = speaks(input, place);
  const cast = (["scallop", "crab", "shrimp"] as const).map((name) => silhouetteOf(name));
  const count = isWide ? 11 : shape === "square" ? 7 : 6;
  const audience = rowOf(
    Array.from({ length: count }, (_, index) => {
      const pose = cast[(index * 2) % 3] ?? cast[0];
      return [`listens-${index}`, pose as (typeof cast)[number]] as const;
    }),
    {
      ...{ left: 26 * unit, width: format.width - 52 * unit, ground: floor + 14 * unit },
      edge: 0,
      scale: HEADS[shape] * unit,
    },
  ).map((drawing): Drawing => ({ ...drawing, role: "setting" }));
  return {
    ...{ color: "yellow", ground: "navy", frame },
    blocks: [
      stage(frame, top, floor),
      shadows(frame, [speaker.drawing], 0.28, top),
      speaker.drawing,
      ...audience,
      pavement(frame, floor, shade("navy")),
      ...title,
      ...when,
      ...details,
    ],
    motion: [
      speaker.motion,
      ...audience.map(({ id }, index) =>
        moves(id, "nods", "0%, 100% { transform: none; } 50% { transform: translateY(6%); }", {
          ...{ at: 900 + ((index * 430) % 1300), lasts: 900, turns: 4, easing: "ease-in-out" },
        }),
      ),
    ].join("\n      "),
  };

  function speaks({ brand }: TemplateInput, box: Box) {
    const { photo } = images;
    if (photo) {
      const portrait = roomiest(PORTRAIT, [box]);
      return {
        drawing: picture(
          input,
          photo,
          { id: "photo", box: { ...portrait, height: top - portrait.top }, stands: [] },
          "object-fit:cover;object-position:50% 25%",
        ),
        motion: `${CAST_CSS}\n      ${arrives("photo", `translateX(${Math.round(format.width - portrait.left)}px)`)}`,
      };
    }
    const pose = emiliaAs({ brand }, "chart", {
      ...{ view: VIEW, ground: 90, contacts: CONTACTS },
    });
    const scale = Math.min(box.width / VIEW.width, box.height / (pose.ground - VIEW.top));
    return {
      drawing: flatAt("emilia", pose, {
        ...{ x: rightOf(box) - (VIEW.width * scale) / 2, ground: top + 8 * unit, scale },
        edge: edgeOf(unit),
      }),
      motion: flatSceneCss(input, "emilia", pose, 0.6),
    };
  }
}
