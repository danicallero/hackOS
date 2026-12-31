"use client";

import {
  CAMPAIGN_DOWNLOAD_MAX_FILES,
  CAMPAIGN_DOWNLOAD_MAX_MB,
  CAMPAIGN_VIDEO_MAX_MB,
  type CampaignAsset,
} from "@hackos/shared/campaigns";
import { ERROR_REASONS } from "@hackos/shared/error-reasons";
import { UPLOAD_MAX_MB } from "@hackos/shared/forms";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { ListToolbar } from "@/components/common/list-toolbar";
import { LoadFailure } from "@/components/common/load-failure";
import { PageSection } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import type { RowAction } from "@/components/common/row-actions";
import { TransferList } from "@/components/common/transfer-list";
import { UploadButton } from "@/components/common/upload-button";
import { Button } from "@/components/ui/button";
import { FieldError } from "@/components/ui/field-error";
import { Skeleton } from "@/components/ui/skeleton";
import { apiErrorReason } from "@/lib/api-error-reason";
import { apiErrorText } from "@/lib/api-error-text";
import {
  CAMPAIGN_ASSET_ACCEPT,
  CAMPAIGN_ASSET_PAGE_SIZE,
  campaignAssetsApi,
  formatFileSize,
} from "@/lib/campaign-assets";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { useAssetStatus } from "../use-campaign-status";
import { AssetPanel } from "./asset-panel";
import { AssetTile } from "./asset-tile";
import { type AssetDownloads, overDownloadLimit, totalBytes } from "./use-asset-downloads";
import { useAssetList } from "./use-asset-list";
import type { CampaignUploads } from "./use-campaign-uploads";

const GRID = "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6";

/** A campaign's images and videos, uploaded and generated. */
export function CampaignFiles({
  campaignId,
  locked,
  revision,
  onChanged,
  uploads,
  downloads,
}: {
  campaignId: number;
  /** Only looks and downloads. */
  locked: boolean;
  revision: number;
  onChanged: () => void;
  uploads: CampaignUploads;
  downloads: AssetDownloads;
}) {
  const { t, language } = useLocale();
  const list = useAssetList(campaignId, revision);
  const status = useAssetStatus(onChanged);
  const [selected, setSelected] = useState<readonly CampaignAsset[]>([]);
  const [open, setOpen] = useState<CampaignAsset | null>(null);
  const [toDelete, setToDelete] = useState<CampaignAsset | null>(null);
  const items = list.data?.items ?? [];
  const nothingToSearch =
    list.initialLoading || (!list.loading && list.total === 0 && !list.filtered);
  const pinned =
    selected.length > 0 ||
    uploads.transfers.transfers.length > 0 ||
    downloads.transfers.transfers.length > 0;
  const limits = !locked && (
    <p className="type-meta">
      {t("campaignFileLimits", { imageMb: UPLOAD_MAX_MB, videoMb: CAMPAIGN_VIDEO_MAX_MB })}
    </p>
  );

  const without = (assets: readonly CampaignAsset[], { id }: CampaignAsset) =>
    assets.filter((asset) => asset.id !== id);
  const select = (asset: CampaignAsset, on: boolean) =>
    setSelected((current) => [...without(current, asset), ...(on ? [asset] : [])]);

  const statusAction = (asset: CampaignAsset): RowAction => {
    const archived = asset.status === "archived";
    return {
      id: "status",
      label: t(archived ? "restore" : "archive"),
      icon: archived ? <ArrowUUpLeftIcon aria-hidden="true" /> : <ArchiveIcon aria-hidden="true" />,
      loading: status.pendingId === asset.id,
      disabled: status.pendingId !== null,
      onSelect: () => void status.toggle(asset),
    };
  };
  const actions = (asset: CampaignAsset): RowAction[] => [
    {
      id: "download",
      label: t("campaignFileDownload"),
      icon: <DownloadSimpleIcon aria-hidden="true" />,
      onSelect: () => downloads.start([asset]),
    },
    ...(locked
      ? []
      : [
          statusAction(asset),
          {
            id: "delete",
            label: t("deleteAction"),
            icon: <TrashIcon aria-hidden="true" />,
            destructive: true,
            onSelect: () => setToDelete(asset),
          },
        ]),
  ];

  return (
    <PageSection
      title={t("campaignFilesReady")}
      action={
        !locked && (
          <UploadButton variant="outline" accept={CAMPAIGN_ASSET_ACCEPT} onFiles={uploads.start} />
        )
      }
    >
      <div className="flex flex-col gap-4">
        {/* The person selects and starts transfers while scrolling: both stay at hand. */}
        <div
          className={cn("space-y-4", pinned && "sticky top-0 z-raised -my-2 bg-background py-2")}
        >
          {!nothingToSearch && (
            <ListToolbar
              search={{
                value: list.search.value,
                onValueChange: list.search.setValue,
                label: t("campaignFileSearch"),
              }}
              filters={list.filters}
              selection={{
                count: selected.length,
                onClear: () => setSelected([]),
                actions: (
                  <>
                    <span className="tabular-nums type-meta">
                      {formatFileSize(totalBytes(selected), language)}
                    </span>
                    <Button
                      variant="outline"
                      disabled={overDownloadLimit(selected)}
                      loading={downloads.transfers.busy}
                      onClick={() => downloads.start(selected)}
                    >
                      <DownloadSimpleIcon aria-hidden="true" />
                      {t("campaignFileDownload")}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() =>
                        setSelected((current) => [
                          ...current,
                          ...items.filter(({ id }) => !current.some((asset) => asset.id === id)),
                        ])
                      }
                    >
                      {t("campaignFileSelectPage")}
                    </Button>
                  </>
                ),
              }}
              feedback={
                overDownloadLimit(selected) && (
                  <FieldError>
                    {t("apiError_campaign_download_limit", {
                      maxFiles: CAMPAIGN_DOWNLOAD_MAX_FILES,
                      maxMb: CAMPAIGN_DOWNLOAD_MAX_MB,
                    })}
                  </FieldError>
                )
              }
            />
          )}
          <TransferList
            queues={[
              { transfers: downloads.transfers, failed: t("couldNotDownloadCampaignFile") },
              { transfers: uploads.transfers, failed: t("uploadFailed") },
            ]}
          />
        </div>
        {limits}
        <AssetGrid list={list}>
          {items.map((asset) => (
            <AssetTile
              key={asset.id}
              asset={asset}
              selected={selected.some(({ id }) => id === asset.id)}
              onSelect={(on) => select(asset, on)}
              onOpen={() => setOpen(asset)}
              actions={actions(asset)}
            />
          ))}
        </AssetGrid>
        <RangePager
          offset={list.offset}
          pageSize={CAMPAIGN_ASSET_PAGE_SIZE}
          total={list.total}
          onOffsetChange={list.setOffset}
        />
        <AssetPanel
          asset={open}
          onClose={() => setOpen(null)}
          onDownload={(asset) => downloads.start([asset])}
        />
        <DeleteAsset
          asset={toDelete}
          onClose={() => setToDelete(null)}
          onDeleted={(asset) => {
            setSelected((current) => without(current, asset));
            onChanged();
          }}
          onArchive={(asset) => void status.toggle(asset)}
        />
      </div>
    </PageSection>
  );
}

function AssetGrid({
  list,
  children,
}: {
  list: ReturnType<typeof useAssetList>;
  children: React.ReactNode;
}) {
  const { t } = useLocale();
  if (list.error) {
    return (
      <LoadFailure
        title={t("couldNotLoadCampaignFiles")}
        error={list.error}
        onRetry={list.reload}
      />
    );
  }
  if (list.initialLoading) {
    return (
      <div aria-hidden="true" className={GRID}>
        {["a", "b", "c", "d", "e", "f"].map((key) => (
          <Skeleton key={key} className="aspect-square w-full" />
        ))}
      </div>
    );
  }
  if (list.total > 0) {
    return (
      <ul aria-label={t("campaignFilesReady")} className={GRID}>
        {children}
      </ul>
    );
  }
  return list.filtered ? (
    <EmptyState
      art="search"
      title={t("noMatchesTitle")}
      action={
        <Button variant="outline" onClick={list.clear}>
          {t("clearFilters")}
        </Button>
      }
    />
  ) : (
    <EmptyState art="folder" title={t("campaignNoFilesYet")} />
  );
}

function DeleteAsset({
  asset,
  onClose,
  onDeleted,
  onArchive,
}: {
  asset: CampaignAsset | null;
  onClose: () => void;
  onDeleted: (asset: CampaignAsset) => void;
  onArchive: (asset: CampaignAsset) => void;
}) {
  const { t } = useLocale();
  const [pending, setPending] = useState(false);

  async function remove() {
    if (!asset) return;
    setPending(true);
    try {
      await campaignAssetsApi.remove(asset);
      toast.success(t("campaignFileWasDeleted"));
      onDeleted(asset);
    } catch (err) {
      const canArchive =
        apiErrorReason(err) === ERROR_REASONS.CAMPAIGN_ASSET_IN_USE && asset.status === "active";
      toast.error(apiErrorText(err, t, t("couldNotDeleteCampaignFile")), {
        compactTitle: t("deleteAction"),
        action: canArchive ? { label: t("archive"), onClick: () => onArchive(asset) } : undefined,
      });
    } finally {
      setPending(false);
      onClose();
    }
  }

  return (
    <AlertModal
      open={asset !== null}
      onOpenChange={(next) => !next && onClose()}
      title={t("campaignFileDeleteTitle", { name: asset?.fileName ?? "" })}
      description={t("campaignFileDeleteDesc")}
      cancelLabel={t("cancel")}
      confirmLabel={t("deleteAction")}
      destructive
      pending={pending}
      onConfirm={() => void remove()}
    />
  );
}
