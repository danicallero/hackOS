import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { edgeOf, emiliaAs, flatAt, flatSceneCss } from "../blocks/cast.js";
import type { Box } from "../blocks/poster.js";
import { groundOf, pavement, shadows } from "../blocks/setting.js";
import {
  arrives,
  besideLogo,
  bottomOf,
  type Color,
  code,
  type Drawing,
  frameOf,
  linkItems,
  rightOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import { shade } from "../brand/shades.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: a notice during the event. The answer people look for is the piece: where, or when, or the
 * notice itself. The color says how urgent it is, and Emilia calls it out when the words leave her room.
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

/** Emilia and her megaphone, in the units of the drawing, and how high she is. */
const VIEW: Box = { left: 9, top: -5, width: 103, height: 96 };
const EMILIA = { wide: 560, square: 400, post: 560, tall: 680 } as const;
/** Of the size the answer has without her: smaller, the notice goes alone. */
const ENOUGH = 0.42;

export function noticeSheet(input: TemplateInput): Sheet {
  const beside = sheetWith(input, true);
  const alone = sheetWith(input, false);
  const sizeOf = ({ sheet, answer }: ReturnType<typeof sheetWith>) => {
    const block = sheet.blocks.find(({ id }) => id === answer);
    return block?.kind === "words" ? block.size : 0;
  };
  return beside.isRead && sizeOf(beside) >= sizeOf(alone) * ENOUGH ? beside.sheet : alone.sheet;
}

function sheetWith(input: TemplateInput, hasEmilia: boolean) {
  const { fields } = input;
  const frame = frameOf(input);
  const { area, format, shape, type, unit } = frame;
  const isWide = shape === "wide";
  const color = COLORS[fields.level ?? ""] ?? "sky";
  const answer = fields.place ? "place" : fields.time ? "time" : "headline";
  const large = { max: LARGEST[shape], grows: true, gap: 60 };

  // Whoever sees a story holds the phone that would have to scan it.
  const target = shape === "tall" && area.top > 200 * unit ? undefined : fields.qr;
  const side = target ? 210 * unit : 0;
  const qr: Drawing | null = target
    ? code(target, {
        ...{ left: rightOf(area) - side, top: bottomOf(area) - side, width: side, height: side },
      })
    : null;
  const details = besideLogo(
    frame,
    linkItems(fields, { max: 36, gap: 0 }).map((item) => ({
      ...item,
      color: item.id === "cta" ? ("yellow" as const) : ("paper" as const),
    })),
    { right: qr ? qr.box.left - 24 * unit : rightOf(area), rises: 110 },
  );
  const stand = Math.min(
    groundOf(frame).stand,
    ...[...details, ...(qr ? [qr] : [])].map(({ box }) => box.top - 26 * unit),
  );
  const line = stand - (isWide ? 40 : 54) * unit;

  const pose = emiliaAs(input, "megaphone", {
    view: VIEW,
    strokes: shade(color === "red" ? "paper" : "ink"),
  });
  const scale = (EMILIA[shape] * unit) / VIEW.height;
  const emilia = flatAt("emilia", pose, {
    ...{ x: format.width - 34 * unit - (VIEW.width * scale) / 2, ground: stand, scale },
    edge: edgeOf(unit),
  });

  const isSmall = answer !== "headline";
  const items: StackItem[] = [
    { id: "label", text: fields.label, face: "text", max: 38, lines: 1 },
    {
      ...{ id: "headline", gap: 28 },
      text: isSmall ? fields.headline : startedWhole(fields.headline),
      ...(isSmall ? { max: shape === "tall" ? 84 : 72, lines: 3 } : large),
    },
    ...(answer === "headline" ? [] : [{ id: answer, text: fields[answer], ...large }]),
  ];
  const more: StackItem[] = [
    ...(answer === "place" ? [{ id: "time", text: fields.time, max: 130, lines: 1 }] : []),
    { id: "detail", text: fields.detail, face: "text", max: 40, lines: 7, gap: 30 },
  ];
  // Under the answer and beside her, or in the same column when the piece is wide or she is not there.
  const isUnder = hasEmilia && !isWide && shape !== "tall";
  const width = hasEmilia && isWide ? emilia.box.left - area.left - 64 * unit : area.width;
  const floor = (hasEmilia && !isWide ? emilia.box.top : line) - 36 * unit;
  const said = stack(frame, { ...area, width, height: floor - area.top }, [
    ...items,
    ...(isUnder ? [] : more.map((item) => ({ ...item, gap: 40 }))),
  ]);
  const start = Math.max(area.top, ...said.map(({ box }) => bottomOf(box))) + 44 * unit;
  const under = isUnder
    ? stack(
        frame,
        {
          ...{ left: area.left, top: start, height: line - start - 30 * unit },
          width: emilia.box.left - area.left - 24 * unit,
        },
        more,
      )
    : [];
  const isRead = [...said, ...under].every(
    ({ size, box }) => size >= 22 * type && bottomOf(box) <= line - 20 * unit,
  );
  const sheet: Sheet = {
    ...{ color, ground: "navy", frame },
    blocks: [
      pavement(frame, line, shade("navy")),
      ...(hasEmilia ? [shadows(frame, [emilia], 0.5, line), emilia] : []),
      ...said,
      ...under,
      ...details,
      ...(qr ? [qr] : []),
    ],
    motion: [
      arrives(answer, "translateX(-110%)", { lasts: 700 }),
      ...(hasEmilia ? [flatSceneCss(input, "emilia", pose, 0.6)] : []),
    ].join("\n      "),
  };
  return { sheet, answer, isRead };
}
