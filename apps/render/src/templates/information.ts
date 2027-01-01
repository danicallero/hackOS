import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { type Box, need } from "../blocks/poster.js";
import { rowWords } from "../blocks/rows.js";
import { placeFor } from "../blocks/setting.js";
import {
  arrives,
  type Block,
  besideLogo,
  bottomOf,
  code,
  type Drawing,
  endOf,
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
  sheetDocument,
  slab,
  stack,
  words,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/**
 * #1420: two to six points to read. What each one is worth goes first, when it has a figure. The
 * tower of the city closes the list when it leaves room at its foot.
 */
export const informationTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.information,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "¿Qué premios hay?",
    ...{ item1: "Mejor proyecto", item1Figure: "1.000 €" },
    ...{ item2: "Mejor proyecto abierto", item2Figure: "500 €" },
    ...{ item3: "Premio del público", item3Figure: "300 €" },
    ...{
      item4: "Mejor primera vez",
      item4Figure: "200 €",
      item4Detail: "Para equipos que se estrenan",
    },
  },
  compose: (input) => sheetDocument(input, informationSheet(input)),
};

/** With more, a landscape piece needs two columns and the figures leave their width to the titles. */
const FEW_POINTS = 4;

const ILLUSTRATIONS: Record<string, readonly ["characters" | "illustrations", string]> = {
  lighthouse: ["illustrations", "lighthouse"],
  compass: ["illustrations", "compassRose"],
  crab: ["characters", "crab"],
  shrimp: ["characters", "shrimp"],
  seagull: ["illustrations", "seagullWingsUp"],
  bus: ["illustrations", "bus"],
};

export interface Point {
  title: string;
  detail: string | undefined;
  figure: string | undefined;
}

export const pointsIn = (fields: TemplateInput["fields"]): Point[] =>
  [1, 2, 3, 4, 5, 6].flatMap((index) => {
    const title = fields[`item${index}`];
    if (!title) return [];
    return [{ title, detail: fields[`item${index}Detail`], figure: fields[`item${index}Figure`] }];
  });

/** The points in rows with a line over each, and the figures in a column of their own. */
function table({ unit, type }: Frame, points: readonly Point[], all: Box, columns: number) {
  const perColumn = Math.ceil(points.length / columns);
  const between = 60 * unit;
  const width = (all.width - between * (columns - 1)) / columns;
  const row = Math.min(all.height / perColumn, 230 * type);
  const hasFigures = points.some(({ figure }) => figure);
  const line = 5 * unit;
  const pad = Math.min(34 * unit, row * 0.12);
  const room = row - line - pad * 2;
  const rows = points.map(
    (_, index): Box => ({
      left: all.left + Math.floor(index / perColumn) * (width + between),
      top: all.top + (index % perColumn) * row,
      ...{ width, height: row },
    }),
  );
  const figureRoom = { ...all, width: width * 0.4, height: room };
  const largest = (points.length > FEW_POINTS ? 80 : 120) * type;
  const figureSize = Math.min(
    ...points.map(({ figure }) =>
      figure ? words("", figure, figureRoom, { max: largest, lines: 1 }).size : largest,
    ),
  );
  const figures = points.map(({ figure }, index) =>
    figure
      ? words(`figure${index + 1}`, figure, figureRoom, { max: figureSize, lines: 1, color: "red" })
      : null,
  );
  const aside = hasFigures
    ? Math.max(...figures.map((figure) => figure?.box.width ?? 0)) + 44 * unit
    : 0;
  const said = rowWords(
    { type },
    rows.map(({ left, top }, index) => ({
      text: {
        title: { id: `item${index + 1}`, text: points[index]?.title },
        detail: { id: `detail${index + 1}`, text: points[index]?.detail },
      },
      box: { left: left + aside, top: top + line + pad, width: width - aside, height: room },
    })),
    hasFigures ? 54 : 72,
  );
  return rows.flatMap(({ left, top }, index): Block[] => {
    const figure = figures[index];
    return [
      slab(`line${index + 1}`, { left, top, width, height: line }, "navy"),
      ...(figure ? [moved(figure, { left, top: top + line + pad })] : []),
      ...(said[index] ?? []),
    ];
  });
}

/** Standing on this line, at the right end of its place. */
function standing(input: TemplateInput, place: Box): Drawing | null {
  const chosen = ILLUSTRATIONS[input.fields.illustration ?? ""];
  if (!chosen) return null;
  const { library } = input.brand;
  const [group, name] = chosen;
  const art = need(library[group], name, library);
  const scale = Math.min(place.width / art.width, place.height / art.height);
  const [width, height] = [art.width * scale, art.height * scale];
  const box = { left: rightOf(place) - width, top: bottomOf(place) - height, width, height };
  return picture(input, art, { id: "illustration", box, touches: ["line1"] });
}

/** The tower in the corner, with the straight side of its rock on the edge of the piece. */
function coast(
  input: TemplateInput,
  { format, logo, unit }: Frame,
  said: readonly Block[],
): Drawing | null {
  const { library } = input.brand;
  const art = need(library.illustrations, "lighthouse", library);
  const box = placeFor(art.width / art.height, {
    ...{ most: 520 * unit, least: 170 * unit, clear: 22 * unit },
    taken: [logo, ...said.flatMap((block) => (block.kind === "words" ? rowsOf(block) : block.box))],
    places: ({ width, height }) => [{ left: format.width - width, top: format.height - height }],
  });
  return box && picture(input, art, { id: "lighthouse", box }, "transform:scaleX(-1)");
}

export function informationSheet(input: TemplateInput): Sheet {
  const { fields, format, images } = input;
  const frame = frameOf(input);
  const { area, shape, unit } = frame;
  const isWide = shape === "wide";
  const points = pointsIn(fields);
  const isStory = shape === "tall" && area.top > 200 * unit;
  const side = fields.qr && !isStory ? 180 * unit : 0;
  const { photo } = images;

  const photoBox: Box | null = !photo
    ? null
    : isWide
      ? { left: format.width * 0.68, top: 0, width: format.width * 0.32, height: format.height }
      : { left: 0, top: 0, width: format.width, height: format.height * 0.26 };
  const floorOf = (details: readonly { box: Box }[]) =>
    Math.min(
      frame.body.top + frame.body.height,
      side ? bottomOf(area) - side - 40 * unit : Number.POSITIVE_INFINITY,
      ...details.map(({ box }) => box.top - 40 * unit),
    );
  const right = photoBox && isWide ? photoBox.left - 50 * unit : rightOf(area);
  const details = besideLogo(
    frame,
    [
      { id: "edition", text: fields.edition, face: "text", max: 30, lines: 1 },
      ...linkItems(fields, { max: 34, gap: 14 }),
    ],
    { right: right - (side ? side + 24 * unit : 0), rises: 170 },
  );
  const top = photoBox && !isWide ? Math.max(area.top, bottomOf(photoBox) + 60 * unit) : area.top;
  const body = { left: area.left, top, width: right - area.left, height: floorOf(details) - top };
  const hasDrawing = !photo && Boolean(ILLUSTRATIONS[fields.illustration ?? ""]);
  const columns = isWide && !photo && points.length > FEW_POINTS ? 2 : 1;
  const beside = isWide && !photo && columns === 1;

  const headWidth = beside ? body.width * 0.36 : body.width * (hasDrawing ? 0.56 : 1);
  const head = stack(
    frame,
    { ...body, width: headWidth, height: body.height * (beside ? 0.7 : 0.34) },
    [
      { id: "headline", text: fields.headline, max: beside ? 116 : 128, lines: beside ? 5 : 3 },
      { id: "lead", text: fields.lead, face: "text", max: 34, lines: 5, gap: 32 },
    ],
  );
  const start = endOf(head, body.top) + 56 * unit;
  const rows = beside
    ? { ...body, left: body.left + body.width * 0.42, width: body.width * 0.58 }
    : { ...body, top: start, height: bottomOf(body) - start };
  const drawing = !hasDrawing
    ? null
    : standing(
        input,
        beside
          ? { left: body.left, top: start, width: headWidth, height: bottomOf(body) - start }
          : {
              left: body.left + headWidth + 24 * unit,
              top: body.top,
              width: body.width - headWidth - 24 * unit,
              height: start - body.top + 4 * unit,
            },
      );
  const qr = side
    ? code(fields.qr as string, {
        ...{ left: right - side, top: bottomOf(area) - side, width: side, height: side },
      })
    : null;
  const art =
    photo && photoBox
      ? picture(input, photo, { id: "photo", box: photoBox }, "object-fit:cover")
      : drawing;
  const list = table(frame, points, rows, columns);
  const said = [...head, ...list, ...details, ...(qr ? [qr] : [])];
  const tower = art ? null : coast(input, frame, said);
  return {
    color: "paper",
    frame,
    blocks: [
      ...(art ? [art] : []),
      ...(tower ? [tower] : []),
      ...head,
      ...list,
      ...details,
      ...(qr ? [qr] : []),
    ],
    motion: points
      .map((_, index) => arrives(`line${index + 1}`, "translateX(-120%)", { at: 300, lasts: 700 }))
      .join("\n      "),
  };
}
