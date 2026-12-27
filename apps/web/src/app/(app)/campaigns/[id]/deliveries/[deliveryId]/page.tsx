"use client";

// #1420

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams } from "next/navigation";
import { useCallback } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { useServerResource } from "@/hooks/use-server-resource";
import { isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { deliveriesApi, deliveryKey } from "@/lib/campaign-deliveries";
import { campaignKey, campaignsApi } from "@/lib/campaigns";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { EmailEditor } from "./email-editor";
import { PostEditor } from "./post-editor";

const isId = (id: number) => Number.isSafeInteger(id) && id > 0;

export default function CampaignDeliveryPage() {
  const { t } = useLocale();
  const { id, deliveryId } = useParams<{ id: string; deliveryId: string }>();
  const canRead = useCan(CAPABILITIES.CAMPAIGNS_READ);
  if (!canRead) return <AccessDenied ask={t("campaignsDeniedDesc")} />;
  return <DeliveryLoader campaignId={Number(id)} id={Number(deliveryId)} />;
}

function DeliveryLoader({ campaignId, id }: { campaignId: number; id: number }) {
  const { t } = useLocale();
  const enabled = isId(campaignId) && isId(id);
  const campaign = useServerResource(
    campaignKey(campaignId),
    (signal) => campaignsApi.get(campaignId, signal),
    { enabled },
  );
  const delivery = useServerResource(
    deliveryKey(campaignId, id),
    (signal) => deliveriesApi.get({ campaignId, id }, signal),
    { enabled },
  );
  const { refresh: refreshCampaign } = campaign;
  const { refresh: refreshDelivery } = delivery;
  const onStale = useCallback(() => {
    refreshCampaign();
    refreshDelivery();
  }, [refreshCampaign, refreshDelivery]);
  const error = delivery.error ?? campaign.error;

  if (!enabled || isNotFoundError(error)) {
    return <PageState art="lost" title={t("campaignDeliveryNotFound")} />;
  }
  if (campaign.data && delivery.data) {
    const Editor = delivery.data.kind === "social" ? PostEditor : EmailEditor;
    return (
      <Editor
        key={delivery.data.id}
        campaign={campaign.data}
        delivery={delivery.data}
        onStale={onStale}
      />
    );
  }
  if (campaign.loading || delivery.loading) return <SkeletonRecord />;
  return (
    <PageState
      title={t("couldNotLoadCampaignDelivery")}
      description={apiErrorText(error, t, t("couldNotLoadCampaignDelivery"))}
      error={error}
      onRetry={() => Promise.all([campaign.reload(), delivery.reload()])}
    />
  );
}
