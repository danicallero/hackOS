import { brandSlot } from "@hackos/shared/brand";
import {
  type CampaignDesign,
  type DesignBackground,
  type DesignBox,
  type DesignColor,
  type DesignLayer,
  type DesignLayerKind,
  type DesignLayerOf,
  designPlacements,
  flatArtName,
  nextLayerId,
} from "@hackos/shared/campaign-design";
import { CAMPAIGN_FORMATS, type CampaignFormatId } from "@hackos/shared/campaign-formats";
import type { CampaignPieceContent, CampaignPieceVariant } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { EMILIA_BOX } from "@hackos/shared/mascot-art";

/** #1420, H55: every change somebody makes to a piece they lay out, without the page. */
export interface DesignWork {
  content: CampaignPieceContent;
  design: CampaignDesign;
}

const FARTHEST = 4000;
/** How far a copy lands from its original, so it is seen. */
const COPY_OFFSET = 40;

const within = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const reachable = ({ left, top, width, height }: DesignBox): DesignBox => ({
  left: within(Math.round(left), -FARTHEST, FARTHEST),
  top: within(Math.round(top), -FARTHEST, FARTHEST),
  width: Math.min(FARTHEST, Math.round(width)),
  height: Math.min(FARTHEST, Math.round(height)),
});

/** The galleries repeat instead of growing, so any size is right for them. */
const isGallery = (art: string) => /^illustrations\.gallery\d$/.test(art);

/** Width over height of a drawing; null when it takes any box. */
export function artRatio(art: string): number | null {
  if (flatArtName(art)) return EMILIA_BOX.width / EMILIA_BOX.height;
  const slot = brandSlot(art);
  return slot && !isGallery(art) ? slot.width / slot.height : null;
}

/** The biggest box of those proportions inside `room`, in its middle. */
export function fittedBox(room: DesignBox, ratio: number): DesignBox {
  const width = Math.min(room.width, room.height * ratio);
  const height = width / ratio;
  return reachable({
    left: room.left + (room.width - width) / 2,
    top: room.top + (room.height - height) / 2,
    ...{ width, height },
  });
}

/** In the middle of the format of the design, `wide` and `tall` parts of its shorter side. */
function middleBox(format: CampaignFormatId, wide: number, tall: number): DesignBox {
  const { width, height } = CAMPAIGN_FORMATS[format];
  const side = Math.min(width, height);
  return reachable({
    left: (width - side * wide) / 2,
    top: (height - side * tall) / 2,
    width: side * wide,
    height: side * tall,
  });
}

const LOOK = { opacity: 100, lock: "none", hidden: false } as const;

const isDarkGround = (background: DesignBackground) =>
  background === "night" || background === "dark" || background === "accent";
const toneOf = (background: DesignBackground): DesignColor => {
  if (background === "openSky") return "sky";
  return background === "night" ? "dark" : background;
};

/** `art` only for a drawing. */
function newLayer(design: CampaignDesign, kind: DesignLayerKind, art = "flat.hello"): DesignLayer {
  const id = nextLayerId(design, kind);
  const { format, background } = design;
  const isDark = isDarkGround(background);
  switch (kind) {
    case "text":
      return {
        ...{ ...LOOK, kind, id, box: middleBox(format, 0.8, 0.25) },
        ...{ font: "heading", weight: 700, size: 100, align: "left", verticalAlign: "top" },
        color: isDark ? "light" : "dark",
      };
    case "image":
      return { ...LOOK, kind, id, box: middleBox(format, 0.6, 0.6), fit: "cover", radius: 0 };
    case "brand": {
      const room = middleBox(format, 0.6, 0.6);
      const ratio = artRatio(art);
      return {
        ...{ ...LOOK, kind, id, art, outline: false, box: ratio ? fittedBox(room, ratio) : room },
        tone: toneOf(background),
      };
    }
    case "shape":
      return {
        ...{ ...LOOK, kind, id, box: middleBox(format, 0.5, 0.5), shape: "rectangle", radius: 0 },
        color: isDark ? "light" : "dark",
      };
  }
}

export function addLayer(work: DesignWork, kind: DesignLayerKind, art?: string) {
  const layer = newLayer(work.design, kind, art);
  const design = { ...work.design, layers: [...work.design.layers, layer] };
  return { work: { ...work, design }, id: layer.id };
}

export const patchDesign = (work: DesignWork, patch: Partial<CampaignDesign>): DesignWork => ({
  ...work,
  design: { ...work.design, ...patch },
});

const covers = (outer: DesignBox, inner: DesignBox) =>
  outer.left <= inner.left &&
  outer.top <= inner.top &&
  outer.left + outer.width >= inner.left + inner.width &&
  outer.top + outer.height >= inner.top + inner.height;

/**
 * What is right on the background follows it: a text or a logo that was read on a light one would
 * vanish on a dark one. `slots` are the drawings of the edition, which can lack the other logo.
 */
export function changeBackground(
  work: DesignWork,
  background: DesignBackground,
  slots: readonly string[],
): DesignWork {
  const { layers, background: before } = work.design;
  const [from, to] = isDarkGround(background)
    ? (["dark", "light"] as const)
    : (["light", "dark"] as const);
  const turns = isDarkGround(background) !== isDarkGround(before);
  const [logoFrom, logoTo] = from === "dark" ? ["-navy", "-cream"] : ["-cream", "-navy"];
  const followed = layers.map((layer, index): DesignLayer => {
    const hasGround = layers
      .slice(0, index)
      .some(({ kind, box }) => (kind === "shape" || kind === "image") && covers(box, layer.box));
    if (layer.lock === "all" || hasGround) return layer;
    if (layer.kind === "text") {
      return turns && layer.color === from ? { ...layer, color: to } : layer;
    }
    if (layer.kind !== "brand") return layer;
    const art = layer.art.replace(new RegExp(`^(logos\\..*)${logoFrom}$`), `$1${logoTo}`);
    return {
      ...layer,
      tone: layer.tone === toneOf(before) ? toneOf(background) : layer.tone,
      art: turns && slots.includes(art) ? art : layer.art,
    };
  });
  return patchDesign(work, { background, layers: followed });
}

/** What can change in a layer without moving it. */
export type LayerPatch = Partial<
  Omit<DesignLayerOf<"text">, "kind" | "id" | "box"> &
    Omit<DesignLayerOf<"image">, "kind" | "id" | "box"> &
    Omit<DesignLayerOf<"brand">, "kind" | "id" | "box"> &
    Omit<DesignLayerOf<"shape">, "kind" | "id" | "box">
>;

export const patchLayer = (work: DesignWork, id: string, patch: LayerPatch): DesignWork =>
  patchDesign(work, {
    layers: work.design.layers.map((layer) =>
      layer.id === id ? ({ ...layer, ...patch } as DesignLayer) : layer,
    ),
  });

/** In the format of the design it is the layer that changes; in any other, only its place there. */
export function placeLayer(
  work: DesignWork,
  format: CampaignFormatId,
  id: string,
  { box, size }: { box?: DesignBox; size?: number },
): DesignWork {
  const { design } = work;
  const now = designPlacements(design, format).get(id);
  if (!now) return work;
  const place = { box: reachable(box ?? now.box), size: size ?? now.size };
  if (format === design.format) {
    return patchDesign(work, {
      layers: design.layers.map((layer) => {
        if (layer.id !== id) return layer;
        return layer.kind === "text"
          ? { ...layer, box: place.box, size: place.size ?? layer.size }
          : { ...layer, box: place.box };
      }),
    });
  }
  const placed = { box: place.box, ...(place.size !== null && { size: place.size }) };
  return patchDesign(work, {
    placements: {
      ...design.placements,
      [format]: { ...design.placements[format], [id]: placed },
    },
  });
}

/** Out of the formats where nothing is left, which is what the API keeps too. */
function withoutPlacement(
  { placements }: CampaignDesign,
  isGone: (format: string, id: string) => boolean,
): CampaignDesign["placements"] {
  return Object.fromEntries(
    Object.entries(placements)
      .map(([format, placed]) => [
        format,
        Object.fromEntries(Object.entries(placed).filter(([id]) => !isGone(format, id))),
      ])
      .filter(([, placed]) => Object.keys(placed as object).length > 0),
  );
}

/** Back to where the format puts it by itself. */
export const resetPlacement = (
  work: DesignWork,
  format: CampaignFormatId,
  id: string,
): DesignWork =>
  patchDesign(work, {
    placements: withoutPlacement(work.design, (other, layer) => other === format && layer === id),
  });

const mapVariants = (
  content: CampaignPieceContent,
  change: (variant: CampaignPieceVariant) => CampaignPieceVariant,
): CampaignPieceContent =>
  Object.fromEntries(
    Object.entries(content).map(([language, variant]) => [language, variant && change(variant)]),
  ) as Partial<Record<Language, CampaignPieceVariant>>;

/** With what every language had in it. */
export function removeLayer({ content, design }: DesignWork, id: string): DesignWork {
  const without = <Value>(values: Record<string, Value>) =>
    Object.fromEntries(Object.entries(values).filter(([name]) => name !== id));
  return {
    content: mapVariants(content, (variant) => ({
      ...variant,
      fields: without(variant.fields),
      images: without(variant.images),
    })),
    design: {
      ...design,
      layers: design.layers.filter((layer) => layer.id !== id),
      placements: withoutPlacement(design, (_, layer) => layer === id),
    },
  };
}

/** Just above the original, with the same text and image in every language. */
export function duplicateLayer(work: DesignWork, id: string) {
  const { content, design } = work;
  const index = design.layers.findIndex((layer) => layer.id === id);
  const original = design.layers[index];
  if (!original) return { work, id };
  const copyId = nextLayerId(design, original.kind);
  const moved = (box: DesignBox) =>
    reachable({ ...box, left: box.left + COPY_OFFSET, top: box.top + COPY_OFFSET });
  const copy = { ...original, id: copyId, box: moved(original.box), lock: "none" } as DesignLayer;
  const withCopy = <Value>(values: Record<string, Value>) => {
    const own = values[id];
    return own === undefined ? values : { ...values, [copyId]: own };
  };
  return {
    id: copyId,
    work: {
      content: mapVariants(content, (variant) => ({
        ...variant,
        fields: withCopy(variant.fields),
        images: withCopy(variant.images),
      })),
      design: {
        ...design,
        layers: design.layers.toSpliced(index + 1, 0, copy),
        placements: Object.fromEntries(
          Object.entries(design.placements).map(([format, placed]) => {
            const own = placed[id];
            return [
              format,
              own ? { ...placed, [copyId]: { ...own, box: moved(own.box) } } : placed,
            ];
          }),
        ),
      },
    },
  };
}

/** `ids` from back to front. */
export function orderLayers(work: DesignWork, ids: readonly string[]): DesignWork {
  const byId = new Map(work.design.layers.map((layer) => [layer.id, layer]));
  return patchDesign(work, { layers: ids.flatMap((id) => byId.get(id) ?? []) });
}

/** A drawing in the place of another keeps its middle and stays inside its box. */
export function changeArt(
  work: DesignWork,
  layer: DesignLayerOf<"brand">,
  art: string,
): DesignWork {
  const ratio = artRatio(art);
  const changed = patchLayer(work, layer.id, { art });
  if (!ratio) return changed;
  const fitted = placeLayer(changed, work.design.format, layer.id, {
    box: fittedBox(layer.box, ratio),
  });
  return patchDesign(fitted, {
    placements: Object.fromEntries(
      Object.entries(fitted.design.placements).map(([format, placed]) => {
        const own = placed[layer.id];
        return [
          format,
          own ? { ...placed, [layer.id]: { ...own, box: fittedBox(own.box, ratio) } } : placed,
        ];
      }),
    ),
  });
}

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== "object") return value;
  return Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, own]) => [key, sorted(own)]);
}

/** The database keeps the names in an order of its own. */
export const sameDesign = (left?: CampaignDesign, right?: CampaignDesign): boolean =>
  JSON.stringify(sorted(left)) === JSON.stringify(sorted(right));
