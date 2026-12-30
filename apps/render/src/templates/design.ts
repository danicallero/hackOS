import {
  type DesignBackground,
  type DesignBox,
  type DesignColor,
  type DesignLayer,
  type DesignLayerOf,
  designPlacements,
  flatArtName,
} from "@hackos/shared/campaign-design";
import { CAMPAIGN_FORMATS } from "@hackos/shared/campaign-render";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import {
  FLAT_CSS,
  FLAT_TONES,
  type FlatEntry,
  type FlatTone,
  flatEmilia,
  flatMotionCss,
} from "../blocks/flat-emilia.js";
import { EASE_OUT, exitAndKeyframes } from "../blocks/motion.js";
import { at, need, OPEN_SKY, px } from "../blocks/poster.js";
import { canvasAt, sceneDocument } from "../blocks/scene.js";
import { fitSize, type MeasuredFont, wrappedLines } from "../blocks/text-fit.js";
import { shade } from "../brand/shades.js";
import { type CampaignTemplate, escapeHtml, type TemplateInput } from "./template.js";

const DURATION = 9;
const GESTURE_AT = 1.6;

/**
 * #1420, H55: draws what somebody laid out in the editor. The editor shows this same page and moves
 * its `data-design-layer` elements, so what is dragged there is what comes out here.
 */
export const designTemplate: CampaignTemplate = {
  ...CAMPAIGN_TEMPLATES.design,
  durationSeconds: DURATION,
  stillAtSeconds: 7,
  compose: composeDesign,
};

const COLORS: Record<DesignColor, string> = {
  dark: shade("navy"),
  light: shade("paper"),
  sky: shade("skyPlain"),
  accent: shade("red"),
  highlight: shade("yellow"),
};

const BACKGROUNDS: Record<DesignBackground, string> = {
  ...COLORS,
  openSky: OPEN_SKY,
  night: `linear-gradient(180deg, ${shade("navy")} 0%, ${shade("navyGlow")} 100%)`,
};

const TONES: Record<DesignColor, FlatTone> = {
  dark: FLAT_TONES.navy,
  light: FLAT_TONES.paper,
  sky: FLAT_TONES.sky,
  accent: FLAT_TONES.red,
  highlight: FLAT_TONES.yellow,
};

const LINE = { heading: 1.12, body: 1.34 };
const BODY_FONTS = {
  400: "interRegular",
  600: "interSemibold",
  700: "interBold",
} as const satisfies Record<DesignLayerOf<"text">["weight"], MeasuredFont>;

const measuredFont = ({ font, weight }: DesignLayerOf<"text">): MeasuredFont =>
  font === "heading" ? "arvoBold" : BODY_FONTS[weight];

/** The largest size, up to the one chosen, that keeps every line and every word in the box. */
export function designTextSize(
  layer: DesignLayerOf<"text">,
  text: string,
  { box, size: max }: { box: DesignBox; size: number },
): number {
  const font = measuredFont(layer);
  const paragraphs = text.split("\n");
  const words = text.split(/\s+/).filter(Boolean);
  const room = box.width;
  let size = Math.min(max, ...words.map((word) => fitSize(font, word, { max, room })));
  const height = (at: number) =>
    paragraphs.reduce((lines, line) => lines + wrappedLines(font, line, { size: at, room }), 0) *
    at *
    LINE[layer.font];
  while (size > 1 && height(size) > box.height) size -= 1;
  return size;
}

const JUSTIFY = { top: "flex-start", middle: "center", bottom: "flex-end" } as const;

function textHtml(
  layer: DesignLayerOf<"text">,
  text: string | undefined,
  placement: { box: DesignBox; size: number },
): string {
  if (!text) return "";
  const written = text.replaceAll("\r\n", "\n").trim();
  const size = designTextSize(layer, written, placement);
  const face = layer.font === "heading" ? "Arvo, Inter, serif" : "Inter, sans-serif";
  const weight = layer.font === "heading" ? 700 : layer.weight;
  const style = [
    `justify-content:${JUSTIFY[layer.verticalAlign]}`,
    `text-align:${layer.align}`,
    `color:${COLORS[layer.color]}`,
    `font-family:${face}`,
    `font-weight:${weight}`,
    `font-size:${px(size)}`,
    `line-height:${LINE[layer.font]}`,
  ].join(";");
  return `<div class="words" data-size="${size}" style="${style}"><p>${escapeHtml(written)}</p></div>`;
}

/** The galleries go on side by side, so a wider piece has more of them and not taller ones. */
const isGallery = (art: string) => /^illustrations\.gallery\d$/.test(art);

function brandHtml(
  { brand }: TemplateInput,
  { id, art, tone, outline }: DesignLayerOf<"brand">,
  { width, height }: DesignBox,
): string {
  const { library } = brand;
  const flat = flatArtName(art);
  if (flat) {
    const whole = { left: 0, top: 0, width, height };
    return flatEmilia(library, flat, whole, { id, tone: TONES[tone], sticker: outline });
  }
  const [group, name] = art.split(".") as ["logos" | "characters", string];
  const asset = need(library[group], name, library);
  const { src } = brand.use(asset);
  if (!isGallery(art)) return `<img src="${src}" alt="" style="object-fit:contain" />`;
  const count = Math.max(1, Math.round((width * asset.height) / (height * asset.width)));
  const tile = `<img src="${src}" alt="" style="width:${100 / count}%;height:auto" />`;
  return `<div class="row">${tile.repeat(count)}</div>`;
}

const corners = (radius: number) => `border-radius:${px(radius)}`;

function contentOf(
  input: TemplateInput,
  layer: DesignLayer,
  { box, size }: { box: DesignBox; size: number | null },
): string {
  switch (layer.kind) {
    case "text":
      return textHtml(layer, input.fields[layer.id], { box, size: size ?? layer.size });
    case "image": {
      const asset = input.images[layer.id];
      if (!asset) return "";
      return `<img src="${input.brand.use(asset).src}" alt="" style="object-fit:${layer.fit};${corners(layer.radius)}" />`;
    }
    case "brand":
      return brandHtml(input, layer, box);
    case "shape":
      return `<div class="shape" style="background:${COLORS[layer.color]};${layer.shape === "ellipse" ? "border-radius:50%" : corners(layer.radius)}"></div>`;
  }
}

/** A video of an odd height has a pixel more, which what reaches the edge has to cover too. */
function reachingEdge(box: DesignBox, { formatId, format }: TemplateInput): DesignBox {
  const { width, height } = CAMPAIGN_FORMATS[formatId];
  return {
    ...box,
    width: box.width + (box.left + box.width >= width ? format.width - width : 0),
    height: box.height + (box.top + box.height >= height ? format.height - height : 0),
  };
}

const CSS = `.layer { animation: none; }
      .layer > .motion { position: absolute; inset: 0; }
      .motion > img, .shape { display: block; width: 100%; height: 100%; }
      .words { display: flex; flex-direction: column; width: 100%; height: 100%; }
      .words p { white-space: pre-line; }
      .row { position: absolute; inset: 0; display: flex; align-items: flex-end; overflow: hidden; }
      .row img { display: block; flex: none; }
      .motion > .flat { position: absolute; inset: 0; width: 100% !important; height: 100% !important; }
      ${FLAT_CSS}`;

/** The first layers come in first; what fills the piece is there from the start. */
function entrance(box: DesignBox, { format }: TemplateInput, index: number): string {
  const fills = box.width >= format.width && box.height >= format.height;
  if (fills) return "animation:fade 600ms linear both";
  return `animation:rise 700ms ${EASE_OUT} ${Math.min(200 + index * 90, 1400)}ms both`;
}

function composeDesign(input: TemplateInput): string {
  const { design, formatId, format } = input;
  if (!design) throw new Error("The design template needs a design");
  const placements = designPlacements(design, formatId);
  const gestures: FlatEntry[] = [];
  const layers = design.layers.map((layer, index) => {
    if (layer.hidden) return "";
    const placement = placements.get(layer.id) ?? { box: layer.box, size: null };
    const box = reachingEdge(placement.box, input);
    const flat = layer.kind === "brand" && flatArtName(layer.art);
    if (flat) gestures.push({ id: layer.id, name: flat, start: GESTURE_AT });
    const content = contentOf(input, layer, { ...placement, box });
    return `<div class="layer" data-design-layer="${layer.id}" style="${at(box)};z-index:${index};opacity:${layer.opacity / 100}"><div class="motion" style="${entrance(box, input, index)}">${content}</div></div>`;
  });
  return sceneDocument(input, canvasAt(format, 1), {
    seconds: DURATION,
    sky: BACKGROUNDS[design.background],
    css: `${CSS}
      ${flatMotionCss(input.brand.library, gestures)}
      ${exitAndKeyframes(8.2)}`,
    stage: layers.join("\n      "),
  });
}
