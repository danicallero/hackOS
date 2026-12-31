"use client";

import {
  DESIGN_MAX_IMAGES,
  DESIGN_MAX_LAYERS,
  type DesignLayerKind,
} from "@hackos/shared/campaign-design";
import { CAMPAIGN_FORMAT_IDS, type CampaignFormatId } from "@hackos/shared/campaign-formats";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { ArrowUUpRightIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpRight";
import { ActionGroup } from "@/components/common/action-group";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatName } from "@/lib/campaign-template-copy";
import { useLocale } from "@/lib/i18n";
import { DrawingPicker } from "./drawing-picker";
import { LAYER_ICONS, LAYER_KIND_NAMES } from "./layer-copy";
import type { DesignEditor } from "./use-design-editor";

export function DesignToolbar({ editor, editable }: { editor: DesignEditor; editable: boolean }) {
  const { t } = useLocale();
  const { layers } = editor.design;
  const isFull = layers.length >= DESIGN_MAX_LAYERS;
  const images = layers.filter(({ kind }) => kind === "image").length;
  const face = (kind: DesignLayerKind) => {
    const Icon = LAYER_ICONS[kind];
    return (
      <>
        <Icon aria-hidden="true" />
        {t(LAYER_KIND_NAMES[kind])}
      </>
    );
  };
  const add = (kind: DesignLayerKind) => (
    <Button
      type="button"
      variant="outline"
      disabled={isFull || (kind === "image" && images >= DESIGN_MAX_IMAGES)}
      onClick={() => editor.add(kind)}
    >
      {face(kind)}
    </Button>
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {editable && (
        // biome-ignore lint/a11y/useSemanticElements: buttons that add, not fields to fill.
        <div role="group" aria-label={t("campaignDesignAdd")}>
          <ActionGroup>
            {add("text")}
            {add("image")}
            <DrawingPicker goesOn onChoose={(art) => editor.add("brand", art)}>
              <Button type="button" variant="outline" disabled={isFull}>
                {face("brand")}
              </Button>
            </DrawingPicker>
            {add("shape")}
          </ActionGroup>
        </div>
      )}
      <ActionGroup className="ml-auto">
        {editable && (
          <>
            <IconButton
              size="icon-xs"
              variant="ghost"
              label={t("undo")}
              disabled={!editor.undo}
              onClick={() => editor.undo?.()}
            >
              <ArrowUUpLeftIcon aria-hidden="true" />
            </IconButton>
            <IconButton
              size="icon-xs"
              variant="ghost"
              label={t("campaignDesignRedo")}
              disabled={!editor.redo}
              onClick={() => editor.redo?.()}
            >
              <ArrowUUpRightIcon aria-hidden="true" />
            </IconButton>
          </>
        )}
        <Select
          value={editor.format}
          onValueChange={(next) => editor.setFormat(next as CampaignFormatId)}
        >
          <SelectTrigger aria-label={t("campaignPiecePreviewFormat")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CAMPAIGN_FORMAT_IDS.map((id) => (
              <SelectItem key={id} value={id}>
                {formatName(id, t)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </ActionGroup>
    </div>
  );
}
