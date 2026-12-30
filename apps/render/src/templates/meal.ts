import type { CampaignFormat } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  at,
  type Box,
  EDITION_CSS,
  editionTag,
  GALLERIES_OPACITY,
  header,
  LEAST_SCALE,
  LOCKUP,
  legible,
  OPEN_SKY,
  POSTER,
  px,
  TITLE_CSS,
  title,
  titleIn,
} from "../blocks/poster.js";
import {
  type Canvas,
  canvasAt,
  type Fitted,
  figure,
  fitText,
  galleries,
  safeSize,
  sceneDocument,
  textBlock,
} from "../blocks/scene.js";
import { textWidth } from "../blocks/text-fit.js";
import { ICONS } from "./announcement.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 8;
/** Every dish is served and nothing has started to leave. */
const STILL_AT = 4;
const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const EASE_IN = "cubic-bezier(0.5, 0, 0.9, 0.4)";
const POP = "cubic-bezier(0.34, 1.56, 0.64, 1)";

/**
 * #1420: what there is to eat. When and where never leave the screen; the headline and the
 * dishes, each over its name, are served one after another and taken away, so the MP4 loops.
 */
export const mealTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.meal,
  durationSeconds: DURATION,
  stillAtSeconds: STILL_AT,
  compose: composeMeal,
};

const SLOTS = [1, 2, 3] as const;
const LINE = { time: 1.05, day: 1.15, place: 1.18, name: 1.14 };
/** Width over height of each drawing. */
const RATIO: Record<string, number> = {
  burger: 700 / 611,
  tortilla: 900 / 483,
  churros: 900 / 630,
};
/** The map icon before the place and its gap, as multiples of the text size. */
const PIN = 1.3;
const WHEN = { padding: 44, gap: 36, row: 6, box: 48, place: 0.54 };

export interface When {
  box: Box;
  time: Fitted;
  day: Fitted;
  place: Fitted;
}

export interface Dish {
  slot: number;
  drawing: { name: string; box: Box } | null;
  name: Fitted & { left: number; top: number };
}

export interface MealLayout extends Canvas {
  arrangement: "columns" | "rows";
  frame: Box;
  lockup: Box;
  tag: Box & { size: number };
  title: Box & { size: number };
  when: When;
  /** The table the dishes stand on; rows have a shelf each instead. */
  table: Box | null;
  shelves: Box[];
  dishes: Dish[];
}

const wordsWidth = (font: "arvoBold" | "interBold", { text, size, lines, width }: Fitted) =>
  lines > 1 ? width : Math.min(width, Math.ceil(textWidth(font, text) * size) + 2);

/** The time, large, with the day and the place beside it; the box takes only what they need. */
function whenIn(fields: Record<string, string>, box: Box, align: "left" | "right"): When {
  const inner = box.width - 2 * WHEN.padding;
  const time = fitText("arvoBold", fields.time ?? "", {
    max: 150,
    width: inner * 0.5,
    height: box.height - 40,
    line: LINE.time,
    lines: 1,
  });
  time.width = wordsWidth("arvoBold", time);
  const room = inner - time.width - WHEN.gap;
  const words = box.height - WHEN.box - WHEN.row;
  const day = fitText("interBold", fields.day ?? "", {
    max: 54,
    width: room,
    height: words * (1 - WHEN.place),
    line: LINE.day,
    lines: 1,
  });
  const place = placeIn(fields.place ?? "", room, words * WHEN.place);
  day.width = wordsWidth("interBold", day);
  place.width = wordsWidth("arvoBold", place);
  const side = Math.max(day.width, place.width + place.size * PIN);
  const width = Math.min(box.width, time.width + WHEN.gap + side + 2 * WHEN.padding);
  const left = align === "right" ? box.left + box.width - width : box.left;
  return { box: { ...box, left, width }, time, day, place };
}

/** The icon grows with the text, so its part of the line is known once the size is. */
function placeIn(text: string, width: number, height: number): Fitted {
  const at = (max: number) =>
    fitText("arvoBold", text, {
      max,
      width: width - max * PIN,
      height,
      line: LINE.place,
      lines: 2,
    });
  let max = 48;
  while (max > 1 && at(max).size < max) max -= 1;
  return at(max);
}

/** The drawing as large as its room allows, standing on the room's bottom edge. */
function standing(name: string, room: Box): Box {
  const ratio = RATIO[name] ?? 1;
  const width = Math.min(room.width, room.height * ratio);
  const height = width / ratio;
  return {
    left: room.left + (room.width - width) / 2,
    top: room.top + room.height - height,
    width,
    height,
  };
}

const served = (fields: Record<string, string>) =>
  SLOTS.filter((slot) => fields[`dish${slot}`]).map((slot) => ({
    slot,
    name: fields[`dish${slot}`] ?? "",
    drawing: fields[`dish${slot}Drawing`],
  }));

/** One table across the piece: the dishes stand on it and their names are written on it. */
function columns(fields: Record<string, string>, area: Box, tableHeight: number) {
  const dishes = served(fields);
  const table = {
    ...area,
    top: area.top + area.height - tableHeight,
    height: tableHeight,
  };
  const step = area.width / dishes.length;
  const sizes = dishes.map(({ name }) =>
    fitText("arvoBold", name, {
      max: dishes.length === 1 ? 84 : 62,
      width: step - 48,
      height: tableHeight - 28,
      line: LINE.name,
      lines: 2,
    }),
  );
  const max = Math.min(...sizes.map(({ size }) => size));
  return {
    table,
    shelves: [],
    dishes: dishes.map(({ slot, name, drawing }, index): Dish => {
      const left = area.left + index * step;
      const fitted = fitText("arvoBold", name, {
        max,
        width: step - 48,
        height: tableHeight - 28,
        line: LINE.name,
        lines: 2,
      });
      return {
        slot,
        drawing: drawing
          ? {
              name: drawing,
              box: standing(drawing, {
                left: left + 10,
                top: area.top,
                width: step - 20,
                height: area.height - tableHeight + 10,
              }),
            }
          : null,
        name: { ...fitted, left: left + 24, top: table.top + (tableHeight - fitted.height) / 2 },
      };
    }),
  };
}

/** What a shelf shows under the dish on it. */
const SHELF_LIP = 16;

/** A shelf for each dish, with the drawing on alternate sides of the name. */
function rows(fields: Record<string, string>, area: Box) {
  const dishes = served(fields);
  const step = area.height / dishes.length;
  const half = area.width * 0.42;
  const height = Math.min(step - 30, 400);
  // The dishes come out over the top of their shelves, and the names are written on them.
  const shelf = Math.min(height * 0.72, 260);
  const words = area.width - half - 68;
  const sized = (name: string, max: number) =>
    fitText("arvoBold", name, { max, width: words, height: shelf - 24, line: LINE.name });
  const max = Math.min(...dishes.map(({ name }) => sized(name, 96).size));
  const lines = dishes.map((_, index) => area.top + (index + 1) * step - SHELF_LIP);
  return {
    table: null,
    shelves: lines.map((bottom) => ({
      left: area.left,
      top: bottom - shelf,
      width: area.width,
      height: shelf + SHELF_LIP,
    })),
    dishes: dishes.map(({ slot, name, drawing }, index): Dish => {
      const bottom = lines[index] ?? 0;
      const flipped = index % 2 === 1;
      const fitted = sized(name, max);
      return {
        slot,
        drawing: drawing
          ? {
              name: drawing,
              box: standing(drawing, {
                left: flipped ? area.left + area.width - half - 20 : area.left + 20,
                top: bottom + 3 - height,
                width: half,
                height,
              }),
            }
          : null,
        name: {
          ...fitted,
          left: drawing && !flipped ? area.left + half + 36 : area.left + 32,
          top: bottom - (shelf - SHELF_LIP) / 2 - fitted.height / 2,
        },
      };
    }),
  };
}

const middle = (box: Box & { size: number }, height: number) => ({
  ...box,
  top: box.top + (height - box.height) / 2,
});

export function mealLayout(format: CampaignFormat, fields: Record<string, string>): MealLayout {
  const ratio = format.width / format.height;
  const size = safeSize(format);
  const wide = ratio > 1.5;
  // One dish alone takes the whole width; in a tall format several are larger one above another.
  const arrangement = ratio > 0.9 || served(fields).length === 1 ? "columns" : "rows";
  const base = wide ? [1796, 978] : ratio > 0.9 ? [1180, 1180] : [1080, 1380];
  const canvas = canvasAt(
    format,
    Math.max(
      wide ? LEAST_SCALE : 0,
      Math.min(size.width / (base[0] ?? 1), size.height / (base[1] ?? 1)),
    ),
  );
  const { safe } = canvas;
  const inset = wide ? 58 : 44;
  const left = safe.left + inset;
  const width = safe.width - 2 * inset;
  const lockup = { left: safe.left + 58, top: safe.top, ...LOCKUP };
  const top = safe.top + LOCKUP.height + (wide ? 34 : 40);
  const bottom = safe.top + safe.height;
  const headline = fields.headline ?? "";
  const smallestPlace = 2 * legible(0, canvas.scale) * LINE.place;
  const short = !wide && ratio > 0.9;
  const usualHead = short ? 230 : 180;
  const head = wide ? Math.max(200, WHEN.box + WHEN.row + smallestPlace / WHEN.place) : usualHead;
  const whenHeight = short ? 210 : 170;
  const right = left + width;
  // The place gets more of the row when it would be too small to read in its usual part.
  const whenAt = (part: number) =>
    whenIn(fields, { left: right - width * part, top, width: width * part, height: head }, "right");
  const usual = wide ? whenAt(0.47) : null;
  const isSmall = usual && fields.place && usual.place.size < legible(0, canvas.scale);
  const place = usual
    ? {
        title: middle(
          titleIn(
            headline,
            { left, top, width: width * (isSmall ? 0.44 : 0.5), height: head },
            160,
          ),
          head,
        ),
        when: isSmall ? whenAt(0.53) : usual,
        under: top + head + 34,
      }
    : {
        title: middle(titleIn(headline, { left, top, width, height: head }, 190), head),
        when: whenIn(fields, { left, top: top + head + 24, width, height: whenHeight }, "left"),
        under: top + head + 24 + whenHeight + 30,
      };
  const area = {
    left,
    top: place.under,
    width,
    height: bottom - (arrangement === "rows" ? 60 : 40) - place.under,
  };
  return {
    ...canvas,
    arrangement,
    frame: { ...safe, top: safe.top + 68, height: safe.height - 68 },
    lockup,
    tag: editionTag(fields.edition, lockup, safe.left + safe.width - (wide ? 58 : 0)),
    title: place.title,
    when: place.when,
    ...(arrangement === "columns" ? columns(fields, area, wide ? 128 : 170) : rows(fields, area)),
  };
}

const MAP = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.place}</svg>`;

function whenCard({ box, time, day, place }: When): string {
  const where = place.text
    ? `<div id="where" style="font-size:${px(place.size)}">${MAP}${textBlock("place", place)}</div>`
    : "";
  return `<div id="when" style="${at(box)}">${textBlock("time", time)}<div>${textBlock("day", day)}${where}</div></div>`;
}

function dish({ brand }: TemplateInput, { slot, drawing, name }: Dish, index: number): string {
  const delay = `animation-delay:${600 + index * 350}ms, ${7000 + index * 100}ms`;
  const art = drawing
    ? `<div class="serve" style="${delay}">${figure(brand, "illustrations", drawing.name, drawing.box, `drawing${slot}`)}</div>`
    : "";
  return `${art}<div class="name" id="dish${slot}" style="left:${px(name.left)};top:${px(name.top)};width:${px(name.width)};font-size:${px(name.size)};${delay}">${escapeHtml(name.text)}</div>`;
}

function styles({ arrangement }: MealLayout): string {
  const c = POSTER;
  return `[id^="gallery-"] { opacity: ${GALLERIES_OPACITY}; }
      #frame { border: 3px solid ${c.ink}; border-radius: 44px; }
      ${EDITION_CSS}
      ${TITLE_CSS}
      #when { display: flex; align-items: center; gap: ${px(WHEN.gap)}; padding: 0 ${px(WHEN.padding)};
        background: ${c.ink}; color: ${c.cream}; border-radius: 34px; }
      #time { flex: none; font-family: Arvo, serif; font-weight: 700; line-height: ${LINE.time}; white-space: nowrap; }
      #day { font-weight: 700; line-height: ${LINE.day}; color: ${c.sky}; margin-bottom: ${px(WHEN.row)}; }
      #where { display: flex; align-items: flex-start; gap: 0.25em; }
      #where svg { flex: none; width: 1.05em; height: 1.18em; fill: none; stroke: ${c.sky}; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
      #place { font-family: Arvo, serif; font-weight: 700; line-height: ${LINE.place}; }
      #table, .shelf { background: ${c.cream}; border: 4px solid ${c.ink}; border-radius: 26px; }
      .name { font-family: Arvo, serif; font-weight: 700; line-height: ${LINE.name}; text-wrap: balance;
        ${arrangement === "columns" ? "text-align: center;" : ""} }
      /* Motion: the time and the place are on screen from the first frame to the last. The
         dishes are served one by one and from 7 s are taken away in the same order. */
      #title { animation: rise 600ms ${EASE_OUT} 200ms both, leave 400ms linear 7.1s forwards; }
      .serve { transform-origin: 50% 100%; animation: serve 700ms ${POP} both, away 400ms ${EASE_IN} forwards; }
      .name { animation: rise 600ms ${EASE_OUT} both, leave 400ms linear forwards; }
      .art[id^="drawing"] { transform-origin: 50% 100%; animation: wobble 2s ease-in-out 2.6s 2; }
      @keyframes rise { from { opacity: 0; transform: translateY(40px); } to { opacity: 1; transform: none; } }
      @keyframes serve { from { opacity: 0; transform: translateY(-90px); } 40% { opacity: 1; } to { opacity: 1; transform: none; } }
      @keyframes away { to { opacity: 0; transform: translateY(-90px); } }
      @keyframes wobble { 25% { transform: rotate(-1.5deg); } 75% { transform: rotate(1.5deg); } }
      @keyframes leave { to { opacity: 0; } }`;
}

function composeMeal(input: TemplateInput): string {
  const { format, fields, brand } = input;
  const layout = mealLayout(format, fields);
  const stage = `${galleries(input.brand, layout)}
      <div id="frame" style="${at(layout.frame)}"></div>
      ${header(brand, fields.edition, layout)}
      ${title(fields.headline ?? "", layout.title)}
      ${whenCard(layout.when)}
      ${layout.table ? `<div id="table" style="${at(layout.table)}"></div>` : ""}
      ${layout.shelves.map((box) => `<div class="shelf" style="${at(box)}"></div>`).join("")}
      ${layout.dishes.map((each, index) => dish(input, each, index)).join("")}`;
  return sceneDocument(input, layout, {
    seconds: DURATION,
    sky: OPEN_SKY,
    css: styles(layout),
    stage,
  });
}
