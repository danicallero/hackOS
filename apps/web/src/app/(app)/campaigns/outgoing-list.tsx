"use client";

import { CAMPAIGN_STATUSES, type CampaignOutgoing } from "@hackos/shared/campaigns";
import { ArchiveIcon } from "@phosphor-icons/react/dist/csr/Archive";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { useState } from "react";
import { DeliveryRowState } from "@/components/campaigns/state-badge";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { ListToolbar } from "@/components/common/list-toolbar";
import { RangePager } from "@/components/common/range-pager";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { useListSearch } from "@/hooks/use-list-search";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import {
  canDelete,
  canPlan,
  everythingKey,
  LIST_PAGE_SIZE,
  type OutgoingFilters,
  outgoingApi,
} from "@/lib/campaign-outgoing";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { dayToUtc } from "@/lib/typed-date";
import { CancelDeliveryModal } from "./[id]/cancel-delivery-modal";
import { channelIcon, channelName, kindFilter } from "./channel";
import { DeleteModal, deliveryDeletion } from "./delete-modal";
import { OutgoingRow, outgoingGroup, outgoingHref } from "./outgoing-row";
import { useCampaignStatusOf } from "./use-campaign-status";

const DEFAULTS: Omit<OutgoingFilters, "q"> = { kind: "all", status: "active" };

function ChannelCell({ item }: { item: CampaignOutgoing }) {
  const { t } = useLocale();
  const Icon = channelIcon(item);
  return (
    <span className="flex items-center gap-2">
      <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      <span className="truncate">{channelName(item, t)}</span>
    </span>
  );
}

/** #1420: all of it, the latest change first. */
export function OutgoingList({ canWrite }: { canWrite: boolean }) {
  const { t, language } = useLocale();
  const search = useListSearch();
  const [chosen, setChosen] = usePersistedState("campaigns-list:filters", DEFAULTS);
  const filters: OutgoingFilters = { ...chosen, q: search.query };
  const shown = JSON.stringify(filters);
  const [at, setAt] = useState({ of: shown, offset: 0 });
  // Another search or filter starts from its first page.
  const offset = at.of === shown ? at.offset : 0;
  const [canceling, setCanceling] = useState<CampaignOutgoing | null>(null);
  const [deleting, setDeleting] = useState<CampaignOutgoing | null>(null);
  const page = usePagedResource(everythingKey(filters, offset), (signal) =>
    outgoingApi.everything(filters, offset, signal),
  );
  const { pendingId, toggle } = useCampaignStatusOf(() => void page.reload());
  const archived = chosen.status === "archived";
  const total = page.data?.total ?? 0;

  const when = ({ outAt, plannedOn }: CampaignOutgoing) => {
    if (outAt) return formatEventDate(outAt, language, "dateTime");
    return plannedOn && formatEventDate(dayToUtc(plannedOn), language, "date", "UTC");
  };
  const actionsOf = (item: CampaignOutgoing): RowAction[] => {
    if (!canWrite) return [];
    if (archived)
      return [
        {
          id: "restore",
          label: t("restore"),
          icon: <ArrowUUpLeftIcon aria-hidden="true" />,
          loading: pendingId === item.campaign.id,
          disabled: pendingId !== null,
          onSelect: () => void toggle(item.campaign.id, "restore"),
        },
      ];
    if (canDelete(item))
      return [
        {
          id: "delete",
          label: t("deleteAction"),
          icon: <TrashIcon aria-hidden="true" />,
          destructive: true,
          onSelect: () => setDeleting(item),
        },
      ];
    if (!canPlan(item)) return [];
    return [
      {
        id: "cancel",
        label: t(DELIVERY_COPY[item.kind].cancel),
        icon: <ProhibitIcon aria-hidden="true" />,
        destructive: true,
        onSelect: () => setCanceling(item),
      },
    ];
  };
  const columns: Column<CampaignOutgoing>[] = [
    {
      id: "name",
      header: t("name"),
      cell: (item) => {
        const group = outgoingGroup(item);
        return (
          <div className="min-w-0">
            <p className="truncate type-row-title">{item.name}</p>
            {group && <p {...ROW_META}>{group}</p>}
          </div>
        );
      },
    },
    {
      id: "channel",
      header: t("campaignDeliveryKind"),
      width: "w-48",
      cell: (item) => <ChannelCell item={item} />,
    },
    {
      id: "when",
      header: t("campaignFileDate"),
      width: "w-48",
      className: "tabular-nums",
      cell: when,
    },
    {
      id: "status",
      header: t("statusColumn"),
      width: "w-40",
      cell: (item) => <DeliveryRowState delivery={item} />,
    },
  ];

  return (
    <div className="space-y-4">
      <ListToolbar
        search={{
          label: t("searchCampaignOutgoing"),
          value: search.value,
          onValueChange: search.setValue,
        }}
        filters={[
          kindFilter(t, chosen.kind, (kind) => setChosen((current) => ({ ...current, kind }))),
          {
            id: "status",
            label: t("statusColumn"),
            icon: ArchiveIcon,
            type: "single",
            value: chosen.status,
            resetValue: DEFAULTS.status,
            options: CAMPAIGN_STATUSES.map((status) => ({
              value: status,
              label: t(status === "archived" ? "campaignFileArchived" : "campaignFileActive"),
            })),
            onChange: (status) =>
              setChosen((current) => ({
                ...current,
                status: status as OutgoingFilters["status"],
              })),
          },
        ]}
      />
      <DataTable
        label={t("campaigns")}
        tableClassName="min-w-[40rem]"
        columns={columns}
        data={page.data?.items ?? []}
        getRowId={(item) => String(item.id)}
        getRowHref={outgoingHref}
        rowName={(item) => item.name}
        rowActions={canWrite ? actionsOf : undefined}
        loading={page.initialLoading}
        error={
          page.error !== null && page.data === null
            ? {
                title: t("couldNotLoadCampaignDeliveries"),
                cause: page.error,
                onRetry: page.reload,
              }
            : undefined
        }
        renderMobileRow={(item) => {
          const actions = actionsOf(item);
          return (
            <OutgoingRow
              item={item}
              time={when(item)}
              control={
                actions.length > 0 && (
                  <RowActions
                    menuOnly
                    menuLabel={t("rowActionsAria", { name: item.name })}
                    actions={actions}
                  />
                )
              }
            />
          );
        }}
        pageSize={LIST_PAGE_SIZE}
        empty={{ title: t("noCampaignDeliveries"), art: "megaphone" }}
        filteredEmpty={{
          active: shown !== JSON.stringify({ ...DEFAULTS, q: "" }),
          title: archived && !search.query ? t("noCampaignArchived") : undefined,
          onClear: () => {
            search.setValue("");
            setChosen(DEFAULTS);
          },
        }}
      />
      <RangePager
        offset={offset}
        pageSize={LIST_PAGE_SIZE}
        total={total}
        onOffsetChange={(next) => setAt({ of: shown, offset: next })}
      />
      <CancelDeliveryModal
        delivery={canceling}
        onClose={() => setCanceling(null)}
        onCanceled={() => void page.reload()}
        onRefused={() => void page.reload()}
      />
      <DeleteModal
        deletion={deleting && deliveryDeletion(deleting)}
        onClose={() => setDeleting(null)}
        onDeleted={() => void page.reload()}
      />
    </div>
  );
}
