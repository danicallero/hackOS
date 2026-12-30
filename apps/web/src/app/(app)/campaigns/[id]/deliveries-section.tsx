"use client";

import type { Campaign } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { PageSection } from "@/components/common/page-section";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { DeliveryList } from "./delivery-list";

export function DeliveriesSection({ campaign }: { campaign: Campaign }) {
  const { t } = useLocale();
  const canChange = useCan(CAPABILITIES.CAMPAIGNS_WRITE) && campaign.status === "active";
  return (
    <PageSection title={t("campaignDeliveries")} namedBy="view">
      <DeliveryList campaignId={campaign.id} canChange={canChange} />
    </PageSection>
  );
}
