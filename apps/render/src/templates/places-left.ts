import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { type Box, need } from "../blocks/poster.js";
import {
  arrives,
  besideLogo,
  bottomOf,
  code,
  type Drawing,
  type Frame,
  frameOf,
  picture,
  rightOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  sheetDocument,
  type Words,
  words,
} from "../blocks/sheet.js";
import { textWidth } from "../blocks/text-fit.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: few places left. The number is the piece, and Emilia stands on it. With a photo, the photo
 * takes her place.
 */
export const placesLeftTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES["places-left"],
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    before: "Quedan",
    count: "80",
    after: "plazas",
    dates: "26-28 feb 2027",
    place: "A Coruña",
  },
  compose: (input) => sheetDocument(input, placesLeftSheet(input)),
};

/** Of her drawing: where her feet are across it, and how far they sink into what she stands on. */
const FEET = { middle: 0.4, sink: 0.035 };
const LARGEST = { wide: 900, square: 560, post: 700, tall: 860 } as const;
const EMILIA_SHARE = { wide: 0.4, square: 0.42, post: 0.44, tall: 0.46 } as const;

/** On the last digit, whatever its width, and never over the edge of the piece. */
function standing(input: TemplateInput, { body }: Frame, number: Words, top: number): Drawing {
  const { library } = input.brand;
  const emilia = need(library.characters, "emilia", library);
  const height = (number.box.top - top) / (1 - FEET.sink);
  const width = (height * emilia.width) / emilia.height;
  const digit = textWidth("arvoBold", number.text.slice(-1)) * number.size;
  const left = Math.min(
    rightOf(number.box) - digit / 2 - width * FEET.middle,
    rightOf(body) - width,
  );
  return picture(input, emilia, {
    ...{ id: "emilia", box: { left, top, width, height }, touches: ["count"] },
  });
}

function photoOver(input: TemplateInput, { format }: Frame, bottom: number): Drawing | null {
  const { photo } = input.images;
  if (!photo) return null;
  const box: Box = { left: 0, top: 0, width: format.width, height: bottom };
  return picture(input, photo, { id: "photo", box }, "object-fit:cover;object-position:50% 55%");
}

export function placesLeftSheet(input: TemplateInput): Sheet {
  const { fields } = input;
  const frame = frameOf(input);
  const { body, shape, unit, area } = frame;
  const isWide = shape === "wide";
  const top = area.top;
  const count = fields.count ?? "";
  /** On one line while it is large enough. */
  const title = (id: string, text: string, box: Box): Words => {
    const max = { wide: 190, square: 124, post: 124, tall: 180 }[shape] * unit;
    const whole = words(id, text, box, { max, lines: 1 });
    return whole.size >= max * 0.6 ? whole : words(id, text, box, { max: max * 0.75, lines: 2 });
  };

  const codeSide = fields.qr && shape !== "tall" ? 180 * unit : 0;
  const right = rightOf(area) - (codeSide ? codeSide + 24 * unit : 0);
  const details = besideLogo(
    frame,
    [
      { id: "status", text: fields.status, face: "text", max: 30, lines: 2 },
      { id: "dates", text: fields.dates, face: "text", max: 30, lines: 2, gap: 12 },
      { id: "place", text: fields.place, face: "text", max: 30, lines: 4, gap: 12 },
      { id: "cta", text: fields.cta, max: 34, lines: 1, gap: 16, color: "yellow" },
    ],
    { right, rises: 260 },
  );
  const floor = Math.min(bottomOf(body), ...details.map(({ box }) => box.top - 40 * unit));

  const afterRoom = { ...body, width: (right - body.left) * (isWide ? 0.44 : 1) };
  const after = fields.after
    ? title("after", fields.after, { ...afterRoom, height: 230 * unit })
    : null;
  const numberRoom = isWide
    ? right - body.left - (after ? after.box.width + 48 * unit : 0)
    : body.width;
  const overCode = codeSide && !isWide ? codeSide + 32 * unit - (bottomOf(area) - floor) : 0;
  const under = Math.max(overCode, after && !isWide ? after.box.height + 44 * unit : 0);
  const number = words(
    "count",
    count,
    { ...body, width: numberRoom, height: (floor - top - under) * (1 - EMILIA_SHARE[shape]) },
    { max: LARGEST[shape] * unit, lines: 1, color: "yellow" },
  );
  number.box.top = floor - under - number.box.height;
  if (after) {
    after.box.top = floor - after.box.height;
    if (isWide) after.box.left = rightOf(number.box) + 48 * unit;
  }

  const photo = photoOver(input, frame, number.box.top - 44 * unit);
  const art = photo ?? standing(input, frame, number, top);
  const beforeRoom = Math.max(200 * unit, art.box.left - body.left - 24 * unit);
  const before =
    fields.before && !photo
      ? title("before", fields.before, {
          ...{ left: body.left, top, width: beforeRoom },
          height: number.box.top - top - 24 * unit,
        })
      : null;
  const qr = codeSide
    ? code(fields.qr as string, {
        left: rightOf(area) - codeSide,
        top: bottomOf(area) - codeSide,
        width: codeSide,
        height: codeSide,
      })
    : null;
  return {
    color: "navy",
    frame,
    blocks: [
      ...(photo ? [photo] : []),
      ...(before ? [before] : []),
      number,
      ...(photo ? [] : [art]),
      ...(after ? [after] : []),
      ...details,
      ...(qr ? [qr] : []),
    ],
    motion: photo ? "" : arrives("emilia", `translateY(-${Math.round(bottomOf(art.box) + 40)}px)`),
  };
}
