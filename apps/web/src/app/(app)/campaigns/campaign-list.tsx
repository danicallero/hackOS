"use client";

import type { Campaign, CampaignStatus } from "@hackos/shared/campaigns";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RangePager } from "@/components/common/range-pager";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { CAMPAIGN_PAGE_SIZE, campaignListKey, campaignsApi } from "@/lib/campaigns";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { useCampaignStatus } from "./use-campaign-status";

export function CampaignList({
  status,
  canWrite,
  createAction,
}: {
  status: CampaignStatus;
  canWrite: boolean;
  createAction?: React.ReactNode;
}) {
  const { t, language } = useLocale();
  const stateKey = `campaigns-${status}`;
  const [offset, setOffset] = usePersistedState(`${stateKey}:offset`, 0);
  const page = usePagedResource(campaignListKey(status, offset), (signal) =>
    campaignsApi.list(status, offset, signal),
  );
  const { pendingId, toggle } = useCampaignStatus(page.reload);
  const total = page.data?.total ?? 0;

  // Archiving the only campaign of the last page leaves that page empty.
  const lastOffset = Math.max(0, Math.ceil(total / CAMPAIGN_PAGE_SIZE) - 1) * CAMPAIGN_PAGE_SIZE;
  if (page.data && offset > lastOffset) setOffset(lastOffset);

  const date = (value: string) => formatEventDate(value, language, "dateTime");
  const columns: Column<Campaign>[] = [
    {
      id: "name",
      header: t("name"),
      cell: (campaign) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{campaign.name}</p>
          {campaign.objective && <p {...ROW_META}>{campaign.objective}</p>}
        </div>
      ),
    },
    {
      id: "created",
      header: t("created"),
      width: "w-44",
      className: "tabular-nums",
      cell: (campaign) => date(campaign.createdAt),
    },
    {
      id: "updated",
      header: t("lastUpdated"),
      width: "w-44",
      className: "tabular-nums",
      cell: (campaign) => date(campaign.updatedAt),
    },
  ];

  const archived = status === "archived";
  const rowActions = (campaign: Campaign): RowAction[] => [
    {
      id: "status",
      label: t(archived ? "restore" : "archive"),
      icon: archived ? <ArrowUUpLeftIcon aria-hidden="true" /> : <ArchiveIcon aria-hidden="true" />,
      loading: pendingId === campaign.id,
      disabled: pendingId !== null,
      onSelect: () => void toggle(campaign),
    },
  ];

  return (
    <>
      <DataTable
        label={t("campaigns")}
        columns={columns}
        data={page.data?.items ?? []}
        getRowId={(campaign) => String(campaign.id)}
        getRowHref={(campaign) => `/campaigns/${campaign.id}`}
        rowName={(campaign) => campaign.name}
        rowActions={canWrite ? rowActions : undefined}
        stateKey={stateKey}
        loading={page.initialLoading}
        error={
          page.error
            ? { title: t("couldNotLoadCampaigns"), cause: page.error, onRetry: page.reload }
            : undefined
        }
        empty={
          archived
            ? { title: t("noArchivedCampaigns"), art: "folder" }
            : { title: t("noActiveCampaigns"), art: "megaphone", action: createAction }
        }
        renderMobileRow={(campaign) => (
          <MobileLinkRow
            title={campaign.name}
            href={`/campaigns/${campaign.id}`}
            control={
              canWrite && (
                <RowActions
                  menuOnly
                  menuLabel={t("rowActionsAria", { name: campaign.name })}
                  actions={rowActions(campaign)}
                />
              )
            }
          >
            {campaign.objective && (
              <span className="line-clamp-2 w-full text-sm">{campaign.objective}</span>
            )}
            <span className="tabular-nums">
              {t("lastUpdated")}: {date(campaign.updatedAt)}
            </span>
          </MobileLinkRow>
        )}
      />
      <RangePager
        offset={offset}
        pageSize={CAMPAIGN_PAGE_SIZE}
        total={total}
        onOffsetChange={setOffset}
      />
    </>
  );
}
