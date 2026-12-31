"use client";

import { CAMPAIGN_DELIVERY_MAX_ITEMS, type CampaignAsset } from "@hackos/shared/campaigns";
import { PaintBrushIcon } from "@phosphor-icons/react/dist/csr/PaintBrush";
import { useState } from "react";
import { EmptyLine } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PlainButton } from "@/components/common/plain-button";
import { RangePager } from "@/components/common/range-pager";
import { TransferList } from "@/components/common/transfer-list";
import { UploadButton } from "@/components/common/upload-button";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { surfaceVariants } from "@/components/ui/surface";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { useTransfers } from "@/hooks/use-transfers";
import {
  CAMPAIGN_ASSET_ACCEPT,
  CAMPAIGN_ASSET_PAGE_SIZE,
  type CampaignAssetFilters,
  campaignAssetsApi,
  campaignAssetsKey,
  campaignFileRefusal,
  expireCampaignAssets,
} from "@/lib/campaign-assets";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { AssetPreview, RetryPreview, useAssetPreview } from "../../asset-preview";

const ACTIVE: CampaignAssetFilters = { status: "active", kind: "all", origin: "all", q: "" };

/** The campaign's active files. Pressing one adds it at the end, and pressing it again removes it. */
export function PostFilePicker({
  campaignId,
  chosen,
  full,
  onAdd,
  onRemove,
  onDesign,
  onClose,
}: {
  campaignId: number;
  chosen: readonly number[];
  full: boolean;
  onAdd: (asset: CampaignAsset) => void;
  onRemove: (assetId: number) => void;
  onDesign?: () => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const uploads = useTransfers();
  const [offset, setOffset] = useState(0);
  const page = usePagedResource(campaignAssetsKey(campaignId, ACTIVE, offset, 0), (signal) =>
    campaignAssetsApi.list(campaignId, ACTIVE, offset, signal),
  );
  const assets = page.data?.items;

  async function upload(file: File, signal: AbortSignal, onProgress: (bytes: number) => void) {
    const refusal = campaignFileRefusal(file);
    if (refusal) throw refusal;
    const asset = await campaignAssetsApi.upload(campaignId, file, { signal, onProgress });
    expireCampaignAssets(campaignId);
    void page.reload();
    onAdd(asset);
  }

  return (
    <div className={cn(surfaceVariants({ padding: "compact" }), "space-y-3")}>
      <div className="flex flex-wrap gap-2">
        {onDesign && (
          <Button type="button" variant="outline" disabled={full} onClick={onDesign}>
            <PaintBrushIcon aria-hidden="true" />
            {t("createCampaignPiece")}
          </Button>
        )}
        {!full && (
          <UploadButton
            variant="outline"
            accept={CAMPAIGN_ASSET_ACCEPT}
            onFiles={(files) =>
              uploads.start(
                files.slice(0, CAMPAIGN_DELIVERY_MAX_ITEMS - chosen.length).map((file) => ({
                  name: file.name,
                  size: file.size,
                  run: (signal, onProgress) => upload(file, signal, onProgress),
                })),
              )
            }
          />
        )}
      </div>
      <TransferList queues={[{ transfers: uploads, failed: t("uploadFailed") }]} />
      {page.loading && !assets && <Spinner className="size-5" />}
      {!assets && page.error !== null && (
        <LoadFailure
          title={t("couldNotLoadCampaignFiles")}
          error={page.error}
          onRetry={page.reload}
        />
      )}
      {assets?.length === 0 && <EmptyLine>{t("campaignPostNoFiles")}</EmptyLine>}
      {assets && assets.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-3">
          {assets.map((asset) => {
            const isChosen = chosen.includes(asset.id);
            return (
              <FileChoice
                key={asset.id}
                asset={asset}
                chosen={isChosen}
                disabled={full && !isChosen}
                onToggle={() => (isChosen ? onRemove(asset.id) : onAdd(asset))}
              />
            );
          })}
        </ul>
      )}
      <RangePager
        offset={offset}
        pageSize={CAMPAIGN_ASSET_PAGE_SIZE}
        total={page.data?.total ?? 0}
        onOffsetChange={setOffset}
      />
      {full && (
        <p className="type-meta">
          {t("campaignPostFilesFull", { max: CAMPAIGN_DELIVERY_MAX_ITEMS })}
        </p>
      )}
      <Button type="button" variant="outline" onClick={onClose}>
        {t("done")}
      </Button>
    </div>
  );
}

function FileChoice({
  asset,
  chosen,
  disabled,
  onToggle,
}: {
  asset: CampaignAsset;
  chosen: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const preview = useAssetPreview(asset);
  return (
    <li className="min-w-0 space-y-1">
      <PlainButton
        type="button"
        aria-pressed={chosen}
        disabled={disabled}
        onClick={onToggle}
        className={cn(
          "button-interaction block w-full rounded-control p-1 text-left hover:bg-muted disabled:opacity-50",
          chosen && "bg-primary/10 ring-1 ring-primary",
        )}
      >
        <span className="block aspect-square overflow-hidden rounded-control bg-muted">
          <AssetPreview asset={asset} preview={preview} />
        </span>
        <span className="mt-1 block truncate text-xs">{asset.fileName}</span>
      </PlainButton>
      <RetryPreview asset={asset} preview={preview} className="w-full" />
    </li>
  );
}
