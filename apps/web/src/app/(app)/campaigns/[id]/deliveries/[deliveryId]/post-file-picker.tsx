"use client";

import { CAMPAIGN_DELIVERY_MAX_ITEMS, type CampaignAsset } from "@hackos/shared/campaigns";
import { useState } from "react";
import { EmptyLine } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { PlainButton } from "@/components/common/plain-button";
import { RangePager } from "@/components/common/range-pager";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { surfaceVariants } from "@/components/ui/surface";
import { usePagedResource } from "@/hooks/use-paged-resource";
import {
  CAMPAIGN_ASSET_PAGE_SIZE,
  type CampaignAssetFilters,
  campaignAssetsApi,
  campaignAssetsKey,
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
  onClose,
}: {
  campaignId: number;
  chosen: readonly number[];
  full: boolean;
  onAdd: (asset: CampaignAsset) => void;
  onRemove: (assetId: number) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [offset, setOffset] = useState(0);
  const page = usePagedResource(campaignAssetsKey(campaignId, ACTIVE, offset, 0), (signal) =>
    campaignAssetsApi.list(campaignId, ACTIVE, offset, signal),
  );
  const assets = page.data?.items;
  return (
    <div className={cn(surfaceVariants({ padding: "compact" }), "space-y-3")}>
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
