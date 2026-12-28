"use client";

import type { CampaignAsset } from "@hackos/shared/campaigns";
import { PlainButton } from "@/components/common/plain-button";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { StatusBadge } from "@/components/common/status-badge";
import { Checkbox } from "@/components/ui/checkbox";
import { surfaceVariants } from "@/components/ui/surface";
import { HoverHint } from "@/components/ui/tooltip";
import { formatClipLength, formatFileSize } from "@/lib/campaign-assets";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AssetPreview, RetryPreview, useAssetPreview } from "./asset-preview";

export function AssetTile({
  asset,
  selected,
  onSelect,
  onOpen,
  actions,
}: {
  asset: CampaignAsset;
  selected: boolean;
  onSelect: (selected: boolean) => void;
  onOpen: () => void;
  actions: RowAction[];
}) {
  const { t, language } = useLocale();
  const { fileName: name, madeFrom } = asset;
  const preview = useAssetPreview(asset);
  return (
    <li className="group/row min-w-0 space-y-2">
      <div className="relative">
        <PlainButton
          aria-label={t("campaignFileOpen", { name })}
          onClick={onOpen}
          data-selected={selected || undefined}
          className={cn(
            surfaceVariants({ padding: "none" }),
            "block aspect-square w-full overflow-hidden bg-muted data-selected:border-primary data-selected:ring-1 data-selected:ring-primary",
          )}
        >
          <AssetPreview asset={asset} preview={preview} />
        </PlainButton>
        <RetryPreview
          asset={asset}
          preview={preview}
          className="absolute bottom-2 left-1/2 -translate-x-1/2"
        />
        <span className="absolute top-2 left-2 grid size-8 place-items-center rounded-control bg-background/90">
          <Checkbox
            aria-label={t("campaignFileSelect", { name })}
            checked={selected}
            onCheckedChange={(checked) => onSelect(checked === true)}
          />
        </span>
        {asset.durationMs !== null && (
          <span className="pointer-events-none absolute right-2 bottom-2 rounded-control bg-background/90 px-1.5 text-xs tabular-nums">
            {formatClipLength(asset.durationMs)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 items-start gap-1">
        <div className="min-w-0 flex-1 type-meta">
          <HoverHint text={name} whenCut>
            <p className="type-row-title truncate text-foreground">{name}</p>
          </HoverHint>
          <p className="flex flex-wrap gap-x-3 tabular-nums">
            <span>
              {asset.width} × {asset.height}
            </span>
            <span>{formatFileSize(asset.sizeBytes, language)}</span>
          </p>
          <p className="truncate">{madeFrom?.pieceName ?? t("campaignFileUploaded")}</p>
          {asset.status === "archived" && (
            <StatusBadge tone="neutral">{t("campaignFileArchived")}</StatusBadge>
          )}
        </div>
        <RowActions menuOnly menuLabel={t("rowActionsAria", { name })} actions={actions} />
      </div>
    </li>
  );
}
