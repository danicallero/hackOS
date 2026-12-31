"use client";

import type { CampaignSummary } from "@hackos/shared/campaigns";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RangePager } from "@/components/common/range-pager";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { usePersistedState } from "@/hooks/use-persisted-state";
import {
  CAMPAIGN_PAGE_SIZE,
  type CampaignView,
  campaignListKey,
  campaignsApi,
} from "@/lib/campaigns";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { Starters } from "./starters";
import { useCampaignStatus } from "./use-campaign-status";
import { useStarters } from "./use-starters";

/** Only what there is: a campaign of emails does not say that it has no posts. */
const contents = ({ emails, posts, pieces }: CampaignSummary, t: Translate, kind?: string) =>
  [
    kind,
    emails > 0 && t("campaignEmailCount", { count: emails }),
    posts > 0 && t("campaignPostCount", { count: posts }),
    pieces > 0 && t("campaignPieceCount", { count: pieces }),
  ]
    .filter(Boolean)
    .join(", ") || t("campaignNothingYet");

const EMPTY = {
  active: (t: Translate) => ({ title: t("noActiveCampaigns"), art: "megaphone" as const }),
  templates: (t: Translate) => ({ title: t("noCampaignTemplates"), art: "folder" as const }),
  archived: (t: Translate) => ({ title: t("noArchivedCampaigns"), art: "folder" as const }),
};

export function CampaignList({ view, canWrite }: { view: CampaignView; canWrite: boolean }) {
  const { t, language } = useLocale();
  const stateKey = `campaigns-${view}`;
  const [offset, setOffset] = usePersistedState(`${stateKey}:offset`, 0);
  const page = usePagedResource(campaignListKey(view, offset), (signal) =>
    campaignsApi.list(view, offset, signal),
  );
  const { pendingId, toggle } = useCampaignStatus(page.reload);
  const starters = useStarters(view === "templates" && canWrite);
  const total = page.data?.total ?? 0;

  // Archiving the only campaign of the last page leaves that page empty.
  const lastOffset = Math.max(0, Math.ceil(total / CAMPAIGN_PAGE_SIZE) - 1) * CAMPAIGN_PAGE_SIZE;
  if (page.data && offset > lastOffset) setOffset(lastOffset);

  const date = (value: string) => formatEventDate(value, language, "dateTime");
  const columns: Column<CampaignSummary>[] = [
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
      id: "contents",
      header: t("campaignContents"),
      width: "w-72",
      cell: (campaign) => has(campaign),
    },
    ...(view === "active"
      ? [
          {
            id: "next",
            header: t("campaignNextOut"),
            width: "w-44",
            className: "tabular-nums",
            cell: (campaign: CampaignSummary) => campaign.nextOutAt && date(campaign.nextOutAt),
          },
        ]
      : []),
    {
      id: "updated",
      header: t("lastUpdated"),
      width: "w-44",
      className: "tabular-nums",
      cell: (campaign) => date(campaign.updatedAt),
    },
  ];

  const archived = view === "archived";
  const has = (campaign: CampaignSummary) =>
    contents(campaign, t, archived && campaign.isTemplate ? t("campaignTemplate") : undefined);
  const rowActions = (campaign: CampaignSummary): RowAction[] => [
    {
      id: "status",
      label: t(archived ? "restore" : "archive"),
      icon: archived ? <ArrowUUpLeftIcon aria-hidden="true" /> : <ArchiveIcon aria-hidden="true" />,
      loading: pendingId === campaign.id,
      disabled: pendingId !== null,
      onSelect: () => void toggle(campaign),
    },
  ];

  // "No templates yet" over a ready-made one would contradict it.
  const onlyStarters = page.data?.total === 0 && starters.left.length > 0;
  return (
    <>
      {!onlyStarters && (
        <DataTable
          label={t(view === "templates" ? "campaignTemplates" : "campaigns")}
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
          empty={EMPTY[view](t)}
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
              <span>{has(campaign)}</span>
              {campaign.nextOutAt && (
                <span className="tabular-nums">
                  {t("campaignGoesOut", { date: date(campaign.nextOutAt) })}
                </span>
              )}
            </MobileLinkRow>
          )}
        />
      )}
      <RangePager
        offset={offset}
        pageSize={CAMPAIGN_PAGE_SIZE}
        total={total}
        onOffsetChange={setOffset}
      />
      <Starters {...starters} />
    </>
  );
}
