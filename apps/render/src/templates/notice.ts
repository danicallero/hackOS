import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { type Box, need } from "../blocks/poster.js";
import { along, placeFor } from "../blocks/setting.js";
import {
  arrives,
  bottomOf,
  type Color,
  code,
  type Drawing,
  type Frame,
  frameOf,
  linkItems,
  moved,
  picture,
  rightOf,
  rowsOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  sheetDocument,
  stack,
  words,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: a notice during the event. The answer people look for is the piece: where, or when, or the
 * notice itself. The color says how urgent it is, and a gull brings it when the words leave it room.
 */
export const noticeTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.notice,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "El taller de Rust cambia de aula",
    level: "change",
    place: "Aula 2.1",
    time: "17:30",
  },
  compose: (input) => sheetDocument(input, noticeSheet(input)),
};

const COLORS: Record<string, Color> = { info: "sky", change: "yellow", urgent: "red" };
const LARGEST = { wide: 480, square: 420, post: 440, tall: 460 } as const;

/** A short first word fills a line of its own at this size, and the notice starts with «El». */
const startedWhole = (text: string | undefined) => text?.replace(/^(\p{L}{1,3})\s+/u, "$1\u00a0");

export function noticeSheet(input: TemplateInput): Sheet {
  const { fields } = input;
  const frame = frameOf(input);
  const { body, area, shape, unit, logo } = frame;
  const color = COLORS[fields.level ?? ""] ?? "sky";
  const answer = fields.place ? "place" : fields.time ? "time" : "headline";
  const large = { max: LARGEST[shape], grows: true, gap: 72 };

  // Whoever sees a story holds the phone that would have to scan it.
  const target = shape === "tall" && frame.area.top > 200 * unit ? undefined : fields.qr;
  const side = target ? (shape === "wide" ? 230 : 250) * unit : 0;
  const qr: Drawing | null = target
    ? code(target, {
        ...{ left: rightOf(area) - side, top: bottomOf(area) - side, width: side, height: side },
      })
    : null;
  const timeRoom = qr ? 0 : rightOf(area) - rightOf(logo) - 60 * unit;
  const written =
    answer === "place" && fields.time && !qr
      ? words(
          "time",
          fields.time,
          { left: 0, top: 0, width: timeRoom, height: 110 * unit },
          { max: 110 * unit, lines: 1 },
        )
      : null;
  // Too long for beside the logo, it goes with the rest.
  const time = written && written.size >= 48 * unit ? written : null;
  const corner = time
    ? moved(time, {
        left: rightOf(area) - time.box.width,
        top: bottomOf(area) - time.box.height,
      })
    : null;
  const floor = Math.min(
    bottomOf(body),
    ...[corner?.box, qr?.box].map((box) => (box ? box.top - 40 * unit : Number.POSITIVE_INFINITY)),
  );
  const small = answer !== "headline";
  const items: StackItem[] = [
    { id: "label", text: fields.label, face: "text", max: 38, lines: 1 },
    {
      ...{ id: "headline", gap: 28 },
      text: small ? fields.headline : startedWhole(fields.headline),
      ...(small ? { max: shape === "tall" ? 84 : 68, lines: 3 } : large),
    },
    ...(answer === "place" ? [{ id: "place", text: fields.place, ...large }] : []),
    ...(answer === "time" ? [{ id: "time", text: fields.time, ...large }] : []),
    ...(!time && answer === "place"
      ? [{ id: "time", text: fields.time, max: 90, lines: 1, gap: 36 }]
      : []),
    { id: "detail", text: fields.detail, face: "text", max: 40, lines: 4, gap: 40 },
    ...linkItems(fields, { max: 42, gap: 36 }),
  ];
  const blocks = stack(frame, { ...area, height: floor - area.top }, items);
  const said = [...blocks, ...(corner ? [corner] : [])];
  const gull = flying(input, frame, [...said.flatMap(rowsOf), ...(qr ? [qr.box] : []), logo]);
  return {
    color,
    frame,
    blocks: [...(gull ? [gull] : []), ...said, ...(qr ? [qr] : [])],
    motion: [
      arrives(answer, "translateX(-110%)", { lasts: 700 }),
      ...(gull ? [arrives("gull", "translate(90%, -60%)", { at: 500, lasts: 1500 })] : []),
    ].join("\n      "),
  };
}

/** Small, in the middle of the largest gap of the right side. */
function flying(
  input: TemplateInput,
  { area, unit }: Frame,
  taken: readonly Box[],
): Drawing | null {
  const { library } = input.brand;
  const art = need(library.illustrations, "seagullWingsUp", library);
  const box = placeFor(art.width / art.height, {
    ...{ most: 230 * unit, least: 150 * unit, clear: 56 * unit, taken },
    places: (size) => {
      const room = (place: { left: number; top: number }) =>
        Math.min(...taken.map((other) => distance({ ...place, ...size }, other)));
      return along(area.top, bottomOf(area) - size.height)
        .flatMap((top) =>
          along(rightOf(area) - size.width, area.left + area.width / 2, 8).map((left) => ({
            left,
            top,
          })),
        )
        .sort((one, other) => room(other) - room(one));
    },
  });
  return box && picture(input, art, { id: "gull", box });
}

const distance = (one: Box, other: Box): number =>
  Math.hypot(
    Math.max(0, other.left - rightOf(one), one.left - rightOf(other)),
    Math.max(0, other.top - bottomOf(one), one.top - bottomOf(other)),
  );
