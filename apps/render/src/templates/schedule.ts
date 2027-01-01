import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { paintedAt } from "../blocks/cast.js";
import { type Box, need } from "../blocks/poster.js";
import { rowWords } from "../blocks/rows.js";
import {
  arrives,
  type Block,
  bottomOf,
  endOf,
  frameOf,
  moved,
  rightOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  slab,
  stack,
  words,
} from "../blocks/sheet.js";
import { wallOf } from "../blocks/wall.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * H47, #1420: what there is on a day. It looks like the schedule of the screens of the venue (H42):
 * the day on a blue block, the times on a dark band and an activity in each row, with one line between them.
 */
export const scheduleTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.schedule,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    day: "Sábado 27",
    ...{ activity1: "Desayuno", activity1Time: "09:00", activity1Place: "Cafetería" },
    ...{ activity2: "Contenedores desde cero", activity2Time: "10:30" },
    activity2Place: "Laboratorio 1.2",
    ...{ activity3: "Comida", activity3Time: "14:00", activity3Place: "Cafetería" },
    ...{ activity4: "Soldadura para principiantes", activity4Time: "17:30" },
    activity4Place: "Aula 2.1",
    ...{ activity5: "Torneo de videojuegos", activity5Time: "22:00", activity5Place: "Hall" },
  },
  compose: (input) => sheetDocument(input, scheduleSheet(input)),
};

const SLOTS = [1, 2, 3, 4, 5, 6];
/** Of the height of a tall piece, and how much of the block Emilia fills. */
const HEAD = { wide: 0, square: 0.25, post: 0.24, tall: 0.17 } as const;
const EMILIA = 0.82;

export function scheduleSheet(input: TemplateInput): Sheet {
  const { fields, format, brand } = input;
  const frame = frameOf(input);
  const { area, shape, unit, type } = frame;
  const isWide = shape === "wide";
  const wall = wallOf(frame, fields, { high: HEAD[shape] });
  const { head, headArea, content: list, line } = wall;

  const art = need(brand.library.characters, "emilia", brand.library);
  const high = headArea.height * (isWide ? 0.56 : EMILIA);
  const across = (high * art.width) / art.height;
  const emilia = paintedAt(input, "emilia", ["characters", "emilia"], {
    ...{ x: rightOf(headArea) - across / 2, height: high },
    ground: bottomOf(head) + high * 0.035,
  });
  const dayRoom: Box = isWide
    ? { ...headArea, height: emilia.box.top - area.top - 20 * unit }
    : {
        ...{ ...headArea, width: emilia.box.left - area.left - 50 * unit },
        height: headArea.height - 40 * unit,
      };
  const day = stack(
    frame,
    dayRoom,
    [
      {
        id: "day",
        text: fields.day,
        max: 170,
        lines: !isWide && (fields.day?.length ?? 0) <= 12 ? 1 : 2,
        grows: true,
      },
    ],
    isWide ? "top" : "middle",
  );

  const [start, end] = isWide ? [area.top, bottomOf(area)] : [list.top, bottomOf(list)];
  const activities = SLOTS.filter((slot) => fields[`activity${slot}`]);
  const row = (end - start) / Math.max(1, activities.length);
  const pad = Math.min(24 * unit, row * 0.06);
  const left = isWide ? list.left + 48 * unit : area.left;
  const text = { width: rightOf(area) - left, height: row - line - pad * 2 };
  const topOf = (index: number) => start + index * row + line + pad;
  const middle = (index: number, height: number) => topOf(index) + (text.height - height) / 2;

  const timeMax = Math.min(84 * type, text.height * 0.95);
  const times = activities.map((slot, index) => {
    const time = fields[`activity${slot}Time`];
    const box = { left, top: topOf(index), width: text.width * 0.3, height: text.height };
    return time
      ? words(`time${slot}`, time, box, { max: timeMax, lines: 1, color: "yellow" })
      : null;
  });
  const timeSize = Math.min(...times.map((time) => time?.size ?? timeMax));
  const timeWidth = Math.max(
    0,
    ...times.map((time) => (time ? (time.box.width * timeSize) / time.size : 0)),
  );
  const beside = timeWidth > 0 ? timeWidth + 64 * unit : 0;
  const said = rowWords(
    frame,
    activities.map((slot, index) => ({
      text: {
        title: { id: `activity${slot}`, text: fields[`activity${slot}`] },
        detail: { id: `place${slot}`, text: fields[`activity${slot}Place`] },
      },
      box: {
        ...{ left: left + beside, top: topOf(index) },
        ...{ width: text.width - beside, height: text.height },
      },
    })),
    84,
  );
  const band =
    timeWidth > 0
      ? [slab("line-times", { ...list, width: left + timeWidth + 28 * unit - list.left }, "navy")]
      : [];
  const rows = activities.flatMap((slot, index): Block[] => {
    const time = fields[`activity${slot}Time`];
    const room = { left, top: 0, width: timeWidth + 2, height: text.height };
    const drawn = time
      ? words(`time${slot}`, time, room, { max: timeSize, lines: 1, color: "yellow" })
      : null;
    const block = said[index] ?? [];
    const top = topOf(index);
    const down = middle(index, endOf(block, top) - top) - top;
    return [
      ...(index === 0
        ? []
        : [slab(`line${index + 1}`, { ...list, top: start + index * row, height: line }, "navy")]),
      ...(drawn ? [moved(drawn, { top: middle(index, drawn.box.height) })] : []),
      ...block.map((each) => moved(each, { top: each.box.top + down })),
    ];
  });

  return {
    ...{ color: "sky", ground: "paper", frame },
    blocks: [...wall.ground, ...band, ...rows, ...day, emilia, ...wall.details],
    motion: [
      arrives("day", "translateX(-110%)", { lasts: 700 }),
      ...activities.map((slot, index) =>
        arrives(`activity${slot}`, `translateX(${Math.round(format.width)}px)`, {
          ...{ at: 400 + index * 120, lasts: 700 },
        }),
      ),
    ].join("\n      "),
  };
}
