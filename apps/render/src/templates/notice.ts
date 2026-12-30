import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  arrives,
  bottomOf,
  type Color,
  code,
  type Drawing,
  frameOf,
  linkItems,
  moved,
  rightOf,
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
 * notice itself. The color says how urgent it is, and there is nobody in it.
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
      ...{ id: "headline", text: fields.headline, gap: 28 },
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
  return {
    color,
    frame,
    blocks: [...blocks, ...(corner ? [corner] : []), ...(qr ? [qr] : [])],
    motion: arrives(answer, "translateX(-110%)", { lasts: 700 }),
  };
}
