import { brandSlot } from "@hackos/shared/brand";
import {
  type DesignBackground,
  type DesignColor,
  type DesignLayer,
  type DesignLayerKind,
  flatArtName,
} from "@hackos/shared/campaign-design";
import type { CampaignPieceVariant } from "@hackos/shared/campaigns";
import type { EMILIA_DRAWINGS } from "@hackos/shared/mascot-art";
import { ImageIcon } from "@phosphor-icons/react/dist/csr/Image";
import { ShapesIcon } from "@phosphor-icons/react/dist/csr/Shapes";
import { StickerIcon } from "@phosphor-icons/react/dist/csr/Sticker";
import { TextTIcon } from "@phosphor-icons/react/dist/csr/TextT";
import { brandSlotName } from "@/lib/brand-slot-name";
import type { MessageKey, Translate } from "@/lib/i18n";

export const LAYER_ICONS = {
  text: TextTIcon,
  image: ImageIcon,
  brand: StickerIcon,
  shape: ShapesIcon,
} as const satisfies Record<DesignLayerKind, unknown>;

export const LAYER_KIND_NAMES = {
  text: "campaignDesignTextLayer",
  image: "campaignFileImage",
  brand: "campaignDesignDrawing",
  shape: "campaignDesignShape",
} as const satisfies Record<DesignLayerKind, MessageKey>;

export const BACKGROUND_NAMES: Record<DesignBackground | DesignColor, MessageKey> = {
  dark: "brandColorDark",
  light: "brandColorLight",
  sky: "brandColorSky",
  accent: "brandColorAccent",
  highlight: "brandColorHighlight",
  openSky: "campaignDesignOpenSky",
  night: "campaignDesignNight",
};

export function artName(art: string, t: Translate): string {
  const flat = flatArtName(art);
  if (flat) return t(`campaignArt_${flat as keyof typeof EMILIA_DRAWINGS}`);
  const slot = brandSlot(art);
  return slot ? brandSlotName(slot, t) : art;
}

/** A text goes by its first words, which tell two of them apart. */
export function layerName(
  layer: DesignLayer,
  variant: CampaignPieceVariant | undefined,
  t: Translate,
): string {
  switch (layer.kind) {
    case "text":
      return variant?.fields[layer.id]?.trim() || t("campaignDesignTextLayer");
    case "image":
      return t("campaignFileImage");
    case "brand":
      return artName(layer.art, t);
    case "shape":
      return t(layer.shape === "ellipse" ? "campaignDesignEllipse" : "campaignDesignRectangle");
  }
}
