"use client";

import type { CampaignAsset } from "@hackos/shared/campaigns";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { ImageSquareIcon } from "@phosphor-icons/react/dist/csr/ImageSquare";
import { useState } from "react";
import { Property, PropertyList } from "@/components/common/property-list";
import { SidePanelEditor } from "@/components/common/side-panel-editor";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import { formatClipLength, formatFileSize } from "@/lib/campaign-assets";
import { formatEventDate } from "@/lib/datetime";
import { languageName, useLocale } from "@/lib/i18n";
import { AssetPreview, RetryPreview, useAssetPreview } from "./asset-preview";

export function AssetPanel({
  asset,
  onClose,
  onDownload,
}: {
  asset: CampaignAsset | null;
  onClose: () => void;
  onDownload: (asset: CampaignAsset) => void;
}) {
  const { t } = useLocale();
  // It stays on screen while the panel leaves.
  const [shown, setShown] = useState(asset);
  if (asset && asset !== shown) setShown(asset);
  if (!shown) return null;
  return (
    <SidePanelEditor
      icon={ImageSquareIcon}
      open={asset !== null}
      onOpenChange={(open) => !open && onClose()}
      size="wide"
      cancel={false}
      title={shown.fileName}
      footer={
        <Button onClick={() => onDownload(shown)}>
          <DownloadSimpleIcon aria-hidden="true" />
          {t("campaignFileDownload")}
        </Button>
      }
    >
      <div className="space-y-4">
        <PanelPreview key={shown.id} asset={shown} />
        <AssetProperties asset={shown} />
      </div>
    </SidePanelEditor>
  );
}

function PanelPreview({ asset }: { asset: CampaignAsset }) {
  const preview = useAssetPreview(asset);
  return (
    <div className="relative">
      <Surface padding="none" className="h-[min(50vh,28rem)] overflow-hidden bg-muted">
        <AssetPreview asset={asset} preview={preview} controls />
      </Surface>
      <RetryPreview
        asset={asset}
        preview={preview}
        className="absolute bottom-3 left-1/2 -translate-x-1/2"
      />
    </div>
  );
}

function AssetProperties({ asset }: { asset: CampaignAsset }) {
  const { t, language } = useLocale();
  const { madeFrom, author, durationMs } = asset;
  const authorName = [author?.name, author?.surname].filter(Boolean).join(" ");
  return (
    <PropertyList title={t("campaignFileDetails")} fold={false}>
      <Property label={t("colType")}>
        {t(asset.kind === "video" ? "campaignFileVideo" : "campaignFileImage")}
      </Property>
      <Property label={t("campaignFileOrigin")}>
        {t(asset.origin === "generated" ? "campaignFileGenerated" : "campaignFileUploaded")}
      </Property>
      {madeFrom && <Property label={t("campaignFilePiece")}>{madeFrom.pieceName}</Property>}
      {madeFrom && <Property label={t("versionLabel")}>{madeFrom.version}</Property>}
      {madeFrom && <Property label={t("language")}>{languageName(madeFrom.language)}</Property>}
      {madeFrom && (
        <Property label={t("campaignFileFormat")}>
          {t(`campaignFormat_${madeFrom.format}`)}
        </Property>
      )}
      <Property label={t("campaignFileDimensions")}>
        {asset.width} × {asset.height} px
      </Property>
      {durationMs !== null && (
        <Property label={t("colDuration")}>{formatClipLength(durationMs)}</Property>
      )}
      <Property label={t("campaignFileSize")}>{formatFileSize(asset.sizeBytes, language)}</Property>
      <Property label={t("campaignFileAuthor")}>
        {authorName || t("campaignFileAuthorRemoved")}
      </Property>
      <Property label={t("campaignFileDate")}>
        {formatEventDate(asset.createdAt, language, "dateTime")}
      </Property>
    </PropertyList>
  );
}
