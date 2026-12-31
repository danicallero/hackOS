"use client";

import type { CampaignOutgoing } from "@hackos/shared/campaigns";
import { ArrowUUpLeftIcon } from "@phosphor-icons/react/dist/csr/ArrowUUpLeft";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { type RowAction, RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { SegmentedControl } from "@/components/common/segmented-control";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { DELIVERY_COPY } from "@/lib/campaign-delivery-copy";
import {
  canPlan,
  everythingKey,
  LIST_PAGE_SIZE,
  type OutgoingKind,
  outgoingApi,
} from "@/lib/campaign-outgoing";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { dayToUtc } from "@/lib/typed-date";
import { CancelDeliveryModal } from "./[id]/cancel-delivery-modal";
import { DesignList } from "./design-list";
import { OutgoingRow } from "./outgoing-row";
import { useCampaignStatusOf } from "./use-campaign-status";

type Shown = OutgoingKind | "designs" | "archived";

/** #1420: all of it, the latest change first. */
export function OutgoingList({ canWrite }: { canWrite: boolean }) {
  const { t } = useLocale();
  const [shown, setShown] = usePersistedState<Shown>("campaigns-list:shown", "all");
  return (
    <div className="space-y-4">
      <SegmentedControl<Shown>
        label={t("campaignOutgoingKind")}
        value={shown}
        onValueChange={setShown}
        items={[
          { value: "all", label: t("viewAll") },
          { value: "email", label: t("campaignEmails") },
          { value: "social", label: t("campaignPosts") },
          { value: "designs", label: t("campaignPieces") },
          { value: "archived", label: t("campaignsArchived") },
        ]}
      />
      {shown === "designs" ? (
        <DesignList />
      ) : (
        <Deliveries key={shown} shown={shown} canWrite={canWrite} />
      )}
    </div>
  );
}

function Deliveries({ shown, canWrite }: { shown: Exclude<Shown, "designs">; canWrite: boolean }) {
  const { t, language } = useLocale();
  const archived = shown === "archived";
  const kind = archived ? "all" : shown;
  const [offset, setOffset] = useState(0);
  const [canceling, setCanceling] = useState<CampaignOutgoing | null>(null);
  const page = usePagedResource(everythingKey(kind, archived, offset), (signal) =>
    outgoingApi.everything(kind, archived, offset, signal),
  );
  const { pendingId, toggle } = useCampaignStatusOf(() => void page.reload());
  const when = ({ outAt, plannedOn }: CampaignOutgoing) => {
    if (outAt) return formatEventDate(outAt, language, "dateTime");
    return plannedOn && formatEventDate(dayToUtc(plannedOn), language, "dateLong", "UTC");
  };
  const restore = ({ campaign }: CampaignOutgoing): RowAction => ({
    id: "restore",
    label: t("restore"),
    icon: <ArrowUUpLeftIcon aria-hidden="true" />,
    loading: pendingId === campaign.id,
    disabled: pendingId !== null,
    onSelect: () => void toggle(campaign.id, "restore"),
  });
  const cancel = (item: CampaignOutgoing): RowAction => ({
    id: "cancel",
    label: t(DELIVERY_COPY[item.kind].cancel),
    icon: <ProhibitIcon aria-hidden="true" />,
    destructive: true,
    onSelect: () => setCanceling(item),
  });
  return (
    <>
      <SectionRecords
        query={{ data: page.data?.items ?? null, error: page.error, refetch: page.reload }}
        failure={t("couldNotLoadCampaignDeliveries")}
        empty={
          <EmptyState
            art="megaphone"
            title={t(archived ? "noCampaignArchived" : "noCampaignDeliveries")}
          />
        }
      >
        {(items) => (
          <RowList>
            {items.map((item) => (
              <OutgoingRow
                key={item.id}
                item={item}
                time={when(item)}
                control={
                  canWrite &&
                  (archived || canPlan(item)) && (
                    <RowActions
                      menuOnly
                      menuLabel={t("rowActionsAria", { name: item.name })}
                      actions={[archived ? restore(item) : cancel(item)]}
                    />
                  )
                }
              />
            ))}
          </RowList>
        )}
      </SectionRecords>
      <RangePager
        offset={offset}
        pageSize={LIST_PAGE_SIZE}
        total={page.data?.total ?? 0}
        onOffsetChange={setOffset}
      />
      <CancelDeliveryModal
        delivery={canceling}
        onClose={() => setCanceling(null)}
        onCanceled={() => void page.reload()}
        onRefused={() => void page.reload()}
      />
    </>
  );
}
