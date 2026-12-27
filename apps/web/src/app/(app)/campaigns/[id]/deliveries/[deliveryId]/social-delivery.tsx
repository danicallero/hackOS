"use client";

import type { Campaign, CampaignDeliveryDetail } from "@hackos/shared/campaigns";
import { useLocale } from "@/lib/i18n";
import { CampaignNotice } from "../../campaign-notice";
import { DeliveryFiles } from "./delivery-files";
import { DeliveryRecord } from "./delivery-record";

export function SocialDelivery({
  campaign,
  delivery,
}: {
  campaign: Campaign;
  delivery: CampaignDeliveryDetail;
}) {
  const { t } = useLocale();
  return (
    <DeliveryRecord campaign={campaign} delivery={delivery}>
      <CampaignNotice title={t("campaignSocialReadOnly")} />
      <DeliveryFiles
        title={t("campaignFiles")}
        files={delivery.items.map(({ asset }) => asset)}
        problems={delivery.problems}
      />
    </DeliveryRecord>
  );
}
