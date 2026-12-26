"use client";

import type { CampaignDelivery } from "@hackos/shared/campaigns";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { MobileLinkRow } from "@/components/common/mobile-row";
import { RowList } from "@/components/common/page-section";
import { RangePager } from "@/components/common/range-pager";
import { RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { StatusBadge } from "@/components/common/status-badge";
import { usePagedResource } from "@/hooks/use-paged-resource";
import { usePersistedState } from "@/hooks/use-persisted-state";
import { DELIVERY_PAGE_SIZE, deliveriesApi, deliveryListKey } from "@/lib/campaign-deliveries";
import { DELIVERY_COPY, DELIVERY_KIND, deliveryState } from "@/lib/campaign-delivery-copy";
import { isUnpublished } from "@/lib/campaign-posts";
import { waitingSchedule } from "@/lib/campaign-schedule";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { CancelDeliveryModal } from "./cancel-delivery-modal";

function DeliveryState({ delivery }: { delivery: CampaignDelivery }) {
  const { t } = useLocale();
  const { tone, label } = deliveryState(delivery);
  return <StatusBadge tone={tone}>{t(label)}</StatusBadge>;
}

export function DeliveryList({
  campaignId,
  canChange,
}: {
  campaignId: number;
  canChange: boolean;
}) {
  const { t, language } = useLocale();
  const [offset, setOffset] = usePersistedState(`campaign-${campaignId}-deliveries:offset`, 0);
  const page = usePagedResource(deliveryListKey(campaignId, offset), (signal) =>
    deliveriesApi.list(campaignId, offset, signal),
  );
  const goesOut = (delivery: CampaignDelivery) => {
    const { publication } = delivery;
    const at =
      waitingSchedule(delivery)?.schedule.at ??
      (publication?.status === "scheduled" ? publication.schedule?.at : undefined);
    return at && t("campaignGoesOut", { date: formatEventDate(at, language, "dateTime") });
  };
  const [canceling, setCanceling] = useState<CampaignDelivery | null>(null);

  return (
    <>
      <SectionRecords
        query={{ data: page.data?.items ?? null, error: page.error, refetch: page.reload }}
        failure={t("couldNotLoadCampaignDeliveries")}
        empty={<EmptyState art="megaphone" title={t("noCampaignDeliveries")} />}
      >
        {(deliveries) => (
          <RowList>
            {deliveries.map((delivery) => (
              <MobileLinkRow
                key={delivery.id}
                title={delivery.name}
                href={`/campaigns/${campaignId}/deliveries/${delivery.id}`}
                control={
                  canChange &&
                  delivery.status !== "canceled" &&
                  !delivery.send &&
                  isUnpublished(delivery) &&
                  !waitingSchedule(delivery) && (
                    <RowActions
                      menuOnly
                      menuLabel={t("rowActionsAria", { name: delivery.name })}
                      actions={[
                        {
                          id: "cancel",
                          label: t(DELIVERY_COPY[delivery.kind].cancel),
                          icon: <ProhibitIcon aria-hidden="true" />,
                          destructive: true,
                          onSelect: () => setCanceling(delivery),
                        },
                      ]}
                    />
                  )
                }
              >
                <span>{t(DELIVERY_KIND[delivery.kind])}</span>
                <DeliveryState delivery={delivery} />
                <span className="tabular-nums">
                  {goesOut(delivery) ?? formatEventDate(delivery.updatedAt, language, "dateTime")}
                </span>
              </MobileLinkRow>
            ))}
          </RowList>
        )}
      </SectionRecords>
      <RangePager
        offset={offset}
        pageSize={DELIVERY_PAGE_SIZE}
        total={page.data?.total ?? 0}
        onOffsetChange={setOffset}
      />
      <CancelDeliveryModal
        delivery={canceling}
        onClose={() => setCanceling(null)}
        onCanceled={page.reload}
        onRefused={page.reload}
      />
    </>
  );
}
