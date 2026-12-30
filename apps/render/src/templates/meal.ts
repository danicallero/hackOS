import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import { type Box, need } from "../blocks/poster.js";
import {
  arrives,
  besideLogo,
  type Drawing,
  endOf,
  frameOf,
  picture,
  restOf,
  SHEET_SECONDS,
  SHEET_STILL,
  type Sheet,
  type StackItem,
  sheetDocument,
  stack,
} from "../blocks/sheet.js";
import type { CampaignTemplate, TemplateInput } from "./template.js";

/** #1420: a meal and its dishes, piled up as high as the piece allows. */
export const mealTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.meal,
  durationSeconds: SHEET_SECONDS,
  stillAtSeconds: SHEET_STILL,
  sampleFields: {
    headline: "¡A comer!",
    time: "14:00",
    day: "Sábado 27",
    place: "Cafetería",
    dish1: "Hamburguesa",
    dish1Drawing: "burger",
  },
  compose: (input) => sheetDocument(input, mealSheet(input)),
};

/** What a dish on top covers of the one below, as a share of the one below. */
const SUNK: Record<string, number> = { burger: 0.05, tortilla: 0.3, churros: 0.32 };
/** In a pile the widest goes below. */
const ORDER = ["tortilla", "churros", "burger"];

function pile(input: TemplateInput, names: readonly string[], place: Box): Drawing[] {
  const { library } = input.brand;
  const dishes = [...names]
    .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
    .map((name, level) => {
      const art = need(library.illustrations, name, library);
      const share = 1 - level * 0.14;
      return { name, art, share, height: (share * art.height) / art.width };
    });
  const rises = dishes.map(({ name, height }, index) =>
    index < dishes.length - 1 ? height * (1 - (SUNK[name] ?? 0)) : height,
  );
  const total = rises.reduce((sum, rise) => sum + rise, 0);
  const width = Math.min(place.width, place.height / total);
  let bottom = place.top + place.height;
  return dishes.map(({ art, share, height }, index) => {
    const box = {
      left: place.left + place.width - width + (width * (1 - share)) / 2,
      top: bottom - height * width,
      width: share * width,
      height: height * width,
    };
    bottom -= (rises[index] ?? 0) * width;
    return picture(input, art, { id: `dish-${index}`, box });
  });
}

export function mealSheet(input: TemplateInput): Sheet {
  const { fields, format } = input;
  const frame = frameOf(input);
  const { body, shape, unit } = frame;
  const isWide = shape === "wide";
  const slots = [1, 2, 3];
  const drawn = [...new Set(slots.flatMap((slot) => fields[`dish${slot}Drawing`] || []))];
  const dishes = slots.map(
    (slot, index): StackItem => ({
      ...{ id: `dish${slot}`, text: fields[`dish${slot}`], face: "text" },
      ...{ max: 38, lines: 2, gap: index === 0 ? 40 : 16 },
    }),
  );
  const what: StackItem[] = [
    { id: "headline", text: fields.headline, max: 230, lines: 3, grows: true },
  ];
  const when: StackItem[] = [
    { id: "time", text: fields.time, max: 130, lines: 2, color: "yellow" },
    { id: "day", text: fields.day, max: 46, lines: 1, gap: 30 },
    { id: "place", text: fields.place, max: 46, lines: 3, gap: 14 },
  ];
  const details = besideLogo(
    frame,
    [{ id: "edition", text: fields.edition, face: "text", max: 30, lines: 1 }],
    { right: isWide && drawn.length > 0 ? body.left + body.width * 0.52 : undefined },
  );
  if (drawn.length === 0) {
    const blocks = stack(frame, body, [
      ...what,
      { ...when[0], gap: 60 } as StackItem,
      ...when.slice(1),
      ...dishes,
    ]);
    return { color: "red", frame, blocks: blocks };
  }
  if (isWide) {
    const left = body.left + body.width * 0.55;
    const blocks = stack(frame, { ...body, width: body.width * 0.52 }, [
      ...what,
      { ...when[0], gap: 56 } as StackItem,
      ...when.slice(1),
      ...dishes,
    ]);
    const art = pile(input, drawn, {
      ...{ left, top: format.height * 0.06, width: format.width - left - 50 * unit },
      height: format.height * 0.9,
    });
    return { color: "red", frame, blocks: [...art, ...blocks, ...details], motion: drops(art) };
  }
  const title = stack(frame, { ...body, height: body.height * 0.3 }, what);
  const start = endOf(title, body.top) + 56 * unit;
  const column = stack(
    frame,
    { ...body, top: start, width: body.width * 0.46, height: body.top + body.height - start },
    [...when, ...dishes],
  );
  // The dishes run off the right edge, so they can be larger than the room beside the words.
  const places = restOf(frame, [...column, ...details], start).map((place) => ({
    ...place,
    width: place.width + format.width * 0.16,
    height: place.height - 40 * unit,
  }));
  const art = largest(places.map((place) => pile(input, drawn, place)));
  return {
    color: "red",
    frame,
    blocks: [...art, ...title, ...column, ...details],
    motion: drops(art),
  };
}

const widthOf = (art: readonly Drawing[]) => Math.max(...art.map(({ box }) => box.width));
const largest = (piles: readonly Drawing[][]) =>
  piles.reduce((best, each) => (widthOf(each) > widthOf(best) ? each : best));

const drops = (art: readonly Drawing[]) =>
  art
    .map(({ id, box }, index) =>
      arrives(id, `translateY(-${Math.round(box.top + box.height)}px)`, {
        ...{ at: 200 + index * 350, lasts: 700 },
      }),
    )
    .join("\n      ");
