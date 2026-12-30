"use client";

import type { BrandColors } from "@hackos/shared/brand-colors";
import {
  DESIGN_BACKGROUNDS,
  DESIGN_COLORS,
  DESIGN_MAX_IMAGES,
  DESIGN_MAX_LAYERS,
  DESIGN_MIN_SIDE,
  DESIGN_TEXT_MAX,
  DESIGN_TEXT_MIN,
  type DesignLayer,
  type DesignLayerOf,
  flatArtName,
} from "@hackos/shared/campaign-design";
import type { CampaignTemplateSpec } from "@hackos/shared/campaign-templates";
import type { CampaignPieceVariant } from "@hackos/shared/campaigns";
import type { Language } from "@hackos/shared/locale";
import { CopySimpleIcon } from "@phosphor-icons/react/dist/csr/CopySimple";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useId } from "react";
import { PageSection } from "@/components/common/page-section";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { IconButton } from "@/components/ui/icon-button";
import { Label } from "@/components/ui/label";
import { artRatio } from "@/lib/design-edit";
import type { MessageKey } from "@/lib/i18n";
import { useLocale } from "@/lib/i18n";
import { PieceImageField } from "../piece-image-field";
import { PieceTextField } from "../piece-text-field";
import type { PieceDraft, PieceInput } from "../use-piece-draft";
import { DrawingPicker, useCampaignBrand } from "./drawing-picker";
import { artName, LAYER_KIND_NAMES } from "./layer-copy";
import { ChoiceField, ColorField, NumberField } from "./layer-fields";
import { canMove, canRestyle, type DesignEditor } from "./use-design-editor";

const FARTHEST = 4000;
const LOCKS = [
  ["none", "campaignDesignLock_none"],
  ["position", "campaignDesignLock_position"],
  ["all", "campaignDesignLock_all"],
] as const;
const FONTS = [
  ["heading", "campaignDesignFont_heading"],
  ["body", "campaignDesignFont_body"],
] as const;
const WEIGHTS = [
  ["400", "campaignDesignWeight_400"],
  ["600", "campaignDesignWeight_600"],
  ["700", "campaignDesignWeight_700"],
] as const;
const ALIGNS = [
  ["left", "campaignDesignAlign_left"],
  ["center", "campaignDesignAlign_center"],
  ["right", "campaignDesignAlign_right"],
] as const;
const VERTICAL_ALIGNS = [
  ["top", "campaignDesignAlign_top"],
  ["middle", "campaignDesignAlign_middle"],
  ["bottom", "campaignDesignAlign_bottom"],
] as const;
const FITS = [
  ["cover", "campaignDesignFit_cover"],
  ["contain", "campaignDesignFit_contain"],
] as const;
const SHAPES = [
  ["rectangle", "campaignDesignRectangle"],
  ["ellipse", "campaignDesignEllipse"],
] as const;

interface Props {
  campaignId: number;
  editor: DesignEditor;
  draft: PieceDraft;
  template: CampaignTemplateSpec;
  language: Language;
  variant: CampaignPieceVariant;
}

/** What is selected; the background while nothing is. */
export function DesignProperties(props: Props) {
  const { t } = useLocale();
  const { data } = useCampaignBrand();
  const { editor } = props;
  const colors = data?.colors ?? {};
  if (editor.selected) {
    return (
      <LayerProperties
        key={editor.selected.id}
        {...props}
        layer={editor.selected}
        colors={colors}
      />
    );
  }
  return (
    <PageSection prominent title={t("campaignDesignBackground")}>
      <ColorField
        label={t("campaignDesignBackground")}
        hidesLabel
        value={editor.design.background}
        options={DESIGN_BACKGROUNDS}
        colors={colors}
        disabled={false}
        onChange={(background) =>
          editor.setBackground(background, data?.files.map(({ slot }) => slot) ?? [])
        }
      />
    </PageSection>
  );
}

function LayerProperties({
  layer,
  colors,
  ...props
}: Props & { layer: DesignLayer; colors: BrandColors }) {
  const { t } = useLocale();
  const { editor } = props;
  const { layers } = editor.design;
  const isLocked = !canRestyle(layer);
  const placement = editor.placements.get(layer.id);
  const images = layers.filter(({ kind }) => kind === "image").length;
  const isFull =
    layers.length >= DESIGN_MAX_LAYERS || (layer.kind === "image" && images >= DESIGN_MAX_IMAGES);
  return (
    <PageSection
      prominent
      title={t(LAYER_KIND_NAMES[layer.kind])}
      action={
        <>
          <IconButton
            variant="ghost"
            label={t("duplicate")}
            disabled={isFull}
            onClick={() => editor.duplicate(layer.id)}
          >
            <CopySimpleIcon aria-hidden="true" />
          </IconButton>
          <IconButton
            variant="ghost"
            label={t("deleteAction")}
            disabled={isLocked}
            onClick={() => editor.remove(layer.id)}
          >
            <TrashIcon aria-hidden="true" />
          </IconButton>
        </>
      }
    >
      <div className="space-y-4">
        <LayerContent {...props} layer={layer} colors={colors} disabled={isLocked} />
        <PlaceFields editor={editor} layer={layer} />
        {placement?.isOwn && editor.format !== editor.design.format && canMove(layer) && (
          <Button type="button" variant="outline" onClick={() => editor.resetPlace(layer.id)}>
            {t("campaignDesignAutomaticPlace")}
          </Button>
        )}
        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label={t("campaignDesignOpacity")}
            value={layer.opacity}
            min={5}
            max={100}
            disabled={isLocked}
            onChange={(opacity) => editor.patch(layer.id, { opacity })}
          />
          <ChoiceField
            label={t("campaignDesignLock")}
            value={layer.lock}
            options={LOCKS}
            disabled={false}
            onChange={(lock) => editor.patch(layer.id, { lock })}
          />
        </div>
      </div>
    </PageSection>
  );
}

function PlaceFields({ editor, layer }: { editor: DesignEditor; layer: DesignLayer }) {
  const { t } = useLocale();
  const box = editor.placements.get(layer.id)?.box;
  if (!box) return null;
  const ratio = layer.kind === "brand" ? artRatio(layer.art) : null;
  const fields: { side: keyof typeof box; label: MessageKey; min: number }[] = [
    { side: "left", label: "campaignDesignLeft", min: -FARTHEST },
    { side: "top", label: "campaignDesignTop", min: -FARTHEST },
    { side: "width", label: "campaignDesignWidth", min: DESIGN_MIN_SIDE },
    { side: "height", label: "campaignDesignHeight", min: DESIGN_MIN_SIDE },
  ];

  function place(side: keyof NonNullable<typeof box>, value: number) {
    const next = { ...(box as NonNullable<typeof box>), [side]: value };
    if (ratio && side === "width") next.height = Math.max(DESIGN_MIN_SIDE, value / ratio);
    if (ratio && side === "height") next.width = Math.max(DESIGN_MIN_SIDE, value * ratio);
    editor.place(layer.id, { box: next }, `${side}-${layer.id}`);
  }
  return (
    <div className="grid grid-cols-2 gap-3">
      {fields.map(({ side, label, min }) => (
        <NumberField
          key={side}
          label={t(label)}
          value={box[side]}
          min={min}
          max={FARTHEST}
          disabled={!canMove(layer)}
          onChange={(value) => place(side, value)}
        />
      ))}
    </div>
  );
}

function LayerContent({
  layer,
  ...props
}: Props & { layer: DesignLayer; colors: BrandColors; disabled: boolean }) {
  switch (layer.kind) {
    case "text":
      return <TextContent {...props} layer={layer} />;
    case "image":
      return <ImageContent {...props} layer={layer} />;
    case "brand":
      return <BrandContent {...props} layer={layer} />;
    case "shape":
      return <ShapeContent {...props} layer={layer} />;
  }
}

type ContentProps<Kind extends DesignLayer["kind"]> = Props & {
  layer: DesignLayerOf<Kind>;
  colors: BrandColors;
  disabled: boolean;
};

const problemOf = ({ problems }: PieceDraft, { language, part, name }: PieceInput) =>
  problems.find(
    (problem) => problem.language === language && problem.part === part && problem.name === name,
  );

/** A locked look still takes other words: that is what a piece of a template is for. */
function TextContent({
  editor,
  draft,
  template,
  language,
  layer,
  colors,
  disabled,
}: ContentProps<"text">) {
  const { t } = useLocale();
  const input: PieceInput = { language, part: "field", name: layer.id };
  const size = editor.placements.get(layer.id)?.size ?? layer.size;
  return (
    <>
      <PieceTextField
        input={input}
        template={template}
        content={draft.content}
        problem={problemOf(draft, input)}
        readOnly={false}
        onChange={(value) => draft.setInput(input, value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <ChoiceField
          label={t("campaignDesignFont")}
          value={layer.font}
          options={FONTS}
          disabled={disabled}
          onChange={(font) => editor.patch(layer.id, { font, weight: font === "body" ? 400 : 700 })}
        />
        <NumberField
          label={t("campaignDesignTextSize")}
          value={size}
          min={DESIGN_TEXT_MIN}
          max={DESIGN_TEXT_MAX}
          disabled={disabled}
          onChange={(next) => editor.place(layer.id, { size: next }, `size-${layer.id}`)}
        />
        {layer.font === "body" && (
          <ChoiceField
            label={t("campaignDesignWeight")}
            value={`${layer.weight}`}
            options={WEIGHTS}
            disabled={disabled}
            onChange={(weight) =>
              editor.patch(layer.id, { weight: Number(weight) as typeof layer.weight })
            }
          />
        )}
        <ChoiceField
          label={t("campaignDesignAlign")}
          value={layer.align}
          options={ALIGNS}
          disabled={disabled}
          onChange={(align) => editor.patch(layer.id, { align })}
        />
        <ChoiceField
          label={t("campaignDesignVerticalAlign")}
          value={layer.verticalAlign}
          options={VERTICAL_ALIGNS}
          disabled={disabled}
          onChange={(verticalAlign) => editor.patch(layer.id, { verticalAlign })}
        />
      </div>
      <ColorField
        label={t("campaignDesignColor")}
        value={layer.color}
        options={DESIGN_COLORS}
        colors={colors}
        disabled={disabled}
        onChange={(color) => editor.patch(layer.id, { color })}
      />
    </>
  );
}

function ImageContent({
  campaignId,
  editor,
  draft,
  language,
  variant,
  layer,
  disabled,
}: ContentProps<"image">) {
  const { t } = useLocale();
  const input: PieceInput = { language, part: "image", name: layer.id };
  return (
    <>
      <PieceImageField
        campaignId={campaignId}
        input={input}
        assetId={variant.images[layer.id]}
        required={!layer.hidden}
        problem={problemOf(draft, input)}
        readOnly={false}
        onChange={(value) => draft.setInput(input, value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <ChoiceField
          label={t("campaignDesignFit")}
          value={layer.fit}
          options={FITS}
          disabled={disabled}
          onChange={(fit) => editor.patch(layer.id, { fit })}
        />
        <RadiusField editor={editor} layer={layer} disabled={disabled} />
      </div>
    </>
  );
}

function RadiusField({
  editor,
  layer,
  disabled,
}: {
  editor: DesignEditor;
  layer: DesignLayerOf<"image" | "shape">;
  disabled: boolean;
}) {
  const { t } = useLocale();
  return (
    <NumberField
      label={t("campaignDesignRadius")}
      value={layer.radius}
      min={0}
      max={FARTHEST}
      disabled={disabled}
      onChange={(radius) => editor.patch(layer.id, { radius })}
    />
  );
}

function BrandContent({ editor, layer, colors, disabled }: ContentProps<"brand">) {
  const { t } = useLocale();
  const id = useId();
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 text-sm wrap-anywhere">{artName(layer.art, t)}</span>
        <DrawingPicker chosen={layer.art} onChoose={(art) => editor.setArt(layer, art)}>
          <Button type="button" variant="outline" disabled={disabled}>
            {t("campaignDesignChangeDrawing")}
          </Button>
        </DrawingPicker>
      </div>
      {flatArtName(layer.art) !== null && (
        <>
          <ColorField
            label={t("campaignDesignTone")}
            value={layer.tone}
            options={DESIGN_COLORS}
            colors={colors}
            disabled={disabled}
            onChange={(tone) => editor.patch(layer.id, { tone })}
          />
          <div className="flex min-h-control items-center gap-2">
            <Checkbox
              id={id}
              checked={layer.outline}
              disabled={disabled}
              onCheckedChange={(outline) => editor.patch(layer.id, { outline: outline === true })}
            />
            <Label htmlFor={id}>{t("campaignDesignOutline")}</Label>
          </div>
        </>
      )}
    </>
  );
}

function ShapeContent({ editor, layer, colors, disabled }: ContentProps<"shape">) {
  const { t } = useLocale();
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <ChoiceField
          label={t("campaignDesignShape")}
          value={layer.shape}
          options={SHAPES}
          disabled={disabled}
          onChange={(shape) => editor.patch(layer.id, { shape })}
        />
        {layer.shape === "rectangle" && (
          <RadiusField editor={editor} layer={layer} disabled={disabled} />
        )}
      </div>
      <ColorField
        label={t("campaignDesignColor")}
        value={layer.color}
        options={DESIGN_COLORS}
        colors={colors}
        disabled={disabled}
        onChange={(color) => editor.patch(layer.id, { color })}
      />
    </>
  );
}
