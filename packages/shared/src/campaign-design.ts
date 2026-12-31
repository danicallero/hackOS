import { BRAND_SEQUENCES, BRAND_SLOTS } from "@hackos/shared/brand";
import { BRAND_COLORS } from "@hackos/shared/brand-colors";
import {
  CAMPAIGN_FORMAT_IDS,
  CAMPAIGN_FORMATS,
  type CampaignFormat,
  type CampaignFormatId,
} from "@hackos/shared/campaign-formats";
import { EMILIA_DRAWINGS } from "@hackos/shared/mascot-art";
import { z } from "zod";

/**
 * #1420, H55: a piece somebody lays out by hand. The design says where each layer goes and how it
 * looks; what a layer says or shows stays in the variant of each language, under the layer's id.
 */
export const CAMPAIGN_DESIGN_TEMPLATE = "design";

export const DESIGN_MAX_LAYERS = 30;
/** As many as one render takes (`CAMPAIGN_RENDER_MAX_IMAGES`). */
export const DESIGN_MAX_IMAGES = 12;
/** No word is drawn smaller in a finished file. */
export const DESIGN_TEXT_MIN = 20;
export const DESIGN_TEXT_MAX = 600;
export const DESIGN_MIN_SIDE = 8;
const FARTHEST = 4000;

export const DESIGN_COLORS = BRAND_COLORS;
export type DesignColor = (typeof DESIGN_COLORS)[number];
export const DESIGN_BACKGROUNDS = ["openSky", "night", ...DESIGN_COLORS] as const;
export type DesignBackground = (typeof DESIGN_BACKGROUNDS)[number];
export const DESIGN_LAYER_KINDS = ["text", "image", "brand", "shape"] as const;
export type DesignLayerKind = (typeof DESIGN_LAYER_KINDS)[number];
/** `position` keeps it in its place; `all` also keeps how it looks. */
export const DESIGN_LOCKS = ["none", "position", "all"] as const;
export type DesignLock = (typeof DESIGN_LOCKS)[number];
export const DESIGN_FONTS = ["heading", "body"] as const;
export const DESIGN_WEIGHTS = [400, 600, 700] as const;
export const DESIGN_ALIGNS = ["left", "center", "right"] as const;
export const DESIGN_VERTICAL_ALIGNS = ["top", "middle", "bottom"] as const;
export const DESIGN_SHAPES = ["rectangle", "ellipse"] as const;
export const DESIGN_FITS = ["cover", "contain"] as const;

const FLAT = "flat.";
const isFrame = (name: string) =>
  Object.keys(BRAND_SEQUENCES).some((sequence) => name.startsWith(sequence));

/** The flat Emilias hackOS has and the drawings each edition uploads (#2138). */
export const DESIGN_ART: readonly string[] = [
  ...Object.keys(EMILIA_DRAWINGS).map((name) => `${FLAT}${name}`),
  ...BRAND_SLOTS.filter(({ name }) => !isFrame(name)).map(({ key }) => key),
];

/** The name of a flat Emilia; null for a drawing of the edition. */
export const flatArtName = (art: string): string | null =>
  art.startsWith(FLAT) ? art.slice(FLAT.length) : null;

const whole = (min: number, max: number) => z.number().int().min(min).max(max);

const boxSchema = z.strictObject({
  left: whole(-FARTHEST, FARTHEST),
  top: whole(-FARTHEST, FARTHEST),
  width: whole(DESIGN_MIN_SIDE, FARTHEST),
  height: whole(DESIGN_MIN_SIDE, FARTHEST),
});
/** In pixels of the format it is for. */
export type DesignBox = z.infer<typeof boxSchema>;

const textSize = whole(DESIGN_TEXT_MIN, DESIGN_TEXT_MAX);
const radius = whole(0, FARTHEST).default(0);
const color = z.enum(DESIGN_COLORS);

const layerId = (kind: string) => z.string().regex(new RegExp(`^${kind}[1-9]\\d{0,5}$`));
const common = {
  box: boxSchema,
  opacity: whole(5, 100).default(100),
  lock: z.enum(DESIGN_LOCKS).default("none"),
  hidden: z.boolean().default(false),
};

const layerSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("text"),
    id: layerId("text"),
    ...common,
    font: z.enum(DESIGN_FONTS),
    /** The heading typeface only has its bold. */
    weight: z.literal(DESIGN_WEIGHTS),
    /** The largest it is drawn at: a longer text shrinks to stay in its box. */
    size: textSize,
    align: z.enum(DESIGN_ALIGNS),
    verticalAlign: z.enum(DESIGN_VERTICAL_ALIGNS),
    color,
  }),
  z.strictObject({
    kind: z.literal("image"),
    id: layerId("image"),
    ...common,
    fit: z.enum(DESIGN_FITS),
    radius,
  }),
  z.strictObject({
    kind: z.literal("brand"),
    id: layerId("brand"),
    ...common,
    art: z.enum(DESIGN_ART),
    /** The color a flat Emilia stands on, which decides the ones of her lines. */
    tone: color,
    /** A light edge around a flat Emilia. */
    outline: z.boolean().default(false),
  }),
  z.strictObject({
    kind: z.literal("shape"),
    id: layerId("shape"),
    ...common,
    shape: z.enum(DESIGN_SHAPES),
    color,
    radius,
  }),
]);
export type DesignLayer = z.infer<typeof layerSchema>;
export type DesignLayerOf<Kind extends DesignLayerKind> = Extract<DesignLayer, { kind: Kind }>;

const placementSchema = z.strictObject({ box: boxSchema, size: textSize.optional() });

export const campaignDesignSchema = z
  .strictObject({
    /** The one the boxes of the layers are measured in. */
    format: z.enum(CAMPAIGN_FORMAT_IDS),
    background: z.enum(DESIGN_BACKGROUNDS),
    /** The first one is behind all the others. */
    layers: z.array(layerSchema).max(DESIGN_MAX_LAYERS),
    /** What somebody placed by hand in another format; the rest is placed by itself. */
    placements: z
      .partialRecord(
        z.enum(CAMPAIGN_FORMAT_IDS),
        z.record(layerId(`(?:${DESIGN_LAYER_KINDS.join("|")})`), placementSchema),
      )
      .default({}),
  })
  .superRefine(({ format, layers, placements }, context) => {
    const ids = new Set(layers.map(({ id }) => id));
    if (ids.size < layers.length) {
      context.addIssue({ code: "custom", path: ["layers"], message: "Must not repeat an id" });
    }
    if (layers.filter(({ kind }) => kind === "image").length > DESIGN_MAX_IMAGES) {
      context.addIssue({
        code: "custom",
        path: ["layers"],
        message: `Must not have more than ${DESIGN_MAX_IMAGES} images`,
      });
    }
    for (const [other, placed] of Object.entries(placements)) {
      const unknown = Object.keys(placed).filter((id) => !ids.has(id));
      if (other === format || unknown.length > 0) {
        context.addIssue({
          code: "custom",
          path: ["placements", other],
          message:
            other === format
              ? "The layers already say where they go in their own format"
              : `Has no layer ${unknown.join(", ")}`,
        });
      }
    }
  });
export type CampaignDesign = z.infer<typeof campaignDesignSchema>;

export const emptyDesign = (format: CampaignFormatId = "instagram-post"): CampaignDesign => ({
  format,
  background: "sky",
  layers: [],
  placements: {},
});

const STARTER_LOGO = "logos.horizontal-navy";

/**
 * What a piece somebody lays out starts with: a flat ground, a headline (`text1`), one big drawing
 * and the logo, when the edition has it.
 */
export function starterDesign(slots: readonly string[]): CampaignDesign {
  const look = { opacity: 100, lock: "none", hidden: false } as const;
  const drawing = { ...look, kind: "brand", tone: "sky", outline: false } as const;
  const logo: DesignLayer = {
    ...{ ...drawing, id: "brand2", art: STARTER_LOGO },
    box: { left: 80, top: 1215, width: 360, height: 55 },
  };
  return {
    ...emptyDesign(),
    layers: [
      {
        ...{ ...drawing, id: "brand1", art: `${FLAT}hello` },
        box: { left: 105, top: 484, width: 870, height: 667 },
      },
      {
        ...{ ...look, kind: "text", id: "text1", font: "heading", weight: 700, size: 150 },
        ...{ align: "left", verticalAlign: "top", color: "dark" },
        box: { left: 80, top: 80, width: 920, height: 380 },
      },
      ...(slots.includes(STARTER_LOGO) ? [logo] : []),
    ],
  };
}

/** The first number free, so undoing and repeating a step gives the same ids. */
export function nextLayerId(
  { layers }: Pick<CampaignDesign, "layers">,
  kind: DesignLayerKind,
): string {
  let number = 1;
  while (layers.some(({ id }) => id === `${kind}${number}`)) number += 1;
  return `${kind}${number}`;
}

/** What each language fills: the texts and images of its layers, needed unless hidden or a draft. */
export function campaignDesignInputs({ layers }: CampaignDesign, isDraft: boolean) {
  const idsOf = (kind: DesignLayerKind, isRequired: boolean) =>
    layers
      .filter((layer) => layer.kind === kind && !(isDraft || layer.hidden) === isRequired)
      .map(({ id }) => id);
  return {
    requiredFields: idsOf("text", true),
    optionalFields: idsOf("text", false),
    requiredImages: idsOf("image", true),
    optionalImages: idsOf("image", false),
  };
}

/** The files of the edition that it draws (#2138). */
export const campaignDesignSlots = ({ layers }: CampaignDesign): string[] => [
  ...new Set(
    layers.flatMap((layer) =>
      layer.kind === "brand" && !layer.hidden && flatArtName(layer.art) === null ? [layer.art] : [],
    ),
  ),
];

interface Span {
  start: number;
  length: number;
}

type Axis = "x" | "y";
const spanOf = ({ left, top, width, height }: DesignBox, axis: Axis): Span =>
  axis === "x" ? { start: left, length: width } : { start: top, length: height };
const sideOf = ({ width, height }: CampaignFormat, axis: Axis) => (axis === "x" ? width : height);
const safeSpan = ({ width, height, safe }: CampaignFormat, axis: Axis): Span =>
  axis === "x"
    ? { start: safe.left, length: width - safe.left - safe.right }
    : { start: safe.top, length: height - safe.top - safe.bottom };

const reaches = ({ start, length }: Span, side: number) => ({
  start: start <= 0,
  end: start + length >= side,
});

/** Somebody who lines a layer up by hand can miss the margin by a few pixels. */
const MARGIN_REACH = 4;
const onMargins = (span: Span, safe: Span) => ({
  start: Math.abs(span.start - safe.start) <= MARGIN_REACH,
  end: Math.abs(span.start + span.length - safe.start - safe.length) <= MARGIN_REACH,
});

/**
 * What touches an edge or a margin keeps touching it, and what goes from one to the other still
 * does, except a drawing between margins, which has proportions of its own. The rest keeps its place in the safe zone, so two things that were apart stay apart: both axes grow at
 * least as much as `scale`.
 */
function movedSpan(
  span: Span,
  from: CampaignFormat,
  to: CampaignFormat,
  axis: Axis,
  { scale, stretches }: { scale: number; stretches: boolean },
) {
  const [fromSide, toSide] = [sideOf(from, axis), sideOf(to, axis)];
  const edges = reaches(span, fromSide);
  const length = span.length * scale;
  const end = toSide + (span.start + span.length - fromSide) * scale;
  if (edges.start) {
    const start = span.start * scale;
    return { start, length: edges.end ? end - start : length };
  }
  if (edges.end) return { start: end - length, length };
  const [safeFrom, safeTo] = [safeSpan(from, axis), safeSpan(to, axis)];
  const margins = onMargins(span, safeFrom);
  if (margins.start && margins.end && stretches) return safeTo;
  if (margins.start !== margins.end) {
    return { start: margins.start ? safeTo.start : safeTo.start + safeTo.length - length, length };
  }
  const place = (span.start + span.length / 2 - safeFrom.start) / safeFrom.length;
  return { start: safeTo.start + place * safeTo.length - length / 2, length };
}

const holds = (outer: DesignBox, inner: DesignBox) =>
  outer.left <= inner.left &&
  outer.top <= inner.top &&
  outer.left + outer.width >= inner.left + inner.width &&
  outer.top + outer.height >= inner.top + inner.height;

/** The card or the photo a layer is on, which it follows. */
const holderOf = (layers: readonly DesignLayer[], index: number): DesignLayer | undefined =>
  layers
    .slice(0, index)
    .findLast(
      ({ kind, box, hidden }) =>
        (kind === "shape" || kind === "image") && !hidden && holds(box, layers[index]?.box ?? box),
    );

const wholeBox = (x: Span, y: Span): DesignBox => {
  const [left, top] = [Math.round(x.start), Math.round(y.start)];
  return {
    left,
    top,
    width: Math.max(DESIGN_MIN_SIDE, Math.round(x.start + x.length) - left),
    height: Math.max(DESIGN_MIN_SIDE, Math.round(y.start + y.length) - top),
  };
};

export interface DesignPlacement {
  box: DesignBox;
  /** Of a text; null in any other layer. */
  size: number | null;
  /** Somebody placed it in this format, or it is the format of the design. */
  isOwn: boolean;
}

/** Where each layer goes in a format, by its id. */
export function designPlacements(
  design: CampaignDesign,
  formatId: CampaignFormatId,
): ReadonlyMap<string, DesignPlacement> {
  const { layers, placements } = design;
  const sizeOf = (layer: DesignLayer) => (layer.kind === "text" ? layer.size : null);
  if (formatId === design.format) {
    return new Map(
      layers.map((layer) => [layer.id, { box: layer.box, size: sizeOf(layer), isOwn: true }]),
    );
  }
  const from: CampaignFormat = CAMPAIGN_FORMATS[design.format];
  const to: CampaignFormat = CAMPAIGN_FORMATS[formatId];
  const scale = Math.min(
    ...(["x", "y"] as const).map((axis) => safeSpan(to, axis).length / safeSpan(from, axis).length),
  );
  const automatic = new Map<string, Record<Axis, Span>>();
  const placed = new Map<string, DesignPlacement>();
  for (const [index, layer] of layers.entries()) {
    const holder = holderOf(layers, index);
    const spans = (["x", "y"] as const).map((axis) => {
      const span = spanOf(layer.box, axis);
      const held = holder && spanOf(holder.box, axis);
      const edges = held && reaches(held, sideOf(from, axis));
      const margins = held && onMargins(held, safeSpan(from, axis));
      const fills = (edges?.start && edges.end) || (margins?.start && margins.end);
      const base = holder && automatic.get(holder.id)?.[axis];
      if (!held || !base || fills) {
        return movedSpan(span, from, to, axis, { scale, stretches: layer.kind !== "brand" });
      }
      return {
        start: base.start + (span.start - held.start) * scale,
        length: span.length * scale,
      };
    }) as [Span, Span];
    automatic.set(layer.id, { x: spans[0], y: spans[1] });
    const own = placements[formatId]?.[layer.id];
    const size = sizeOf(layer);
    const scaled =
      size && Math.min(DESIGN_TEXT_MAX, Math.max(DESIGN_TEXT_MIN, Math.round(size * scale)));
    placed.set(layer.id, {
      box: own?.box ?? wholeBox(...spans),
      size: size === null ? null : (own?.size ?? scaled),
      isOwn: own !== undefined,
    });
  }
  return placed;
}
