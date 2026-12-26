"use client";

import {
  CAMPAIGN_NAME_MAX_LENGTH,
  type Campaign,
  type CampaignDeliveryDetail,
} from "@hackos/shared/campaigns";
import type { ReactNode } from "react";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import { Property, PropertyList, TextProperty } from "@/components/common/property-list";
import { RecordLayout } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { approverName, DELIVERY_KIND, DELIVERY_STATUS } from "@/lib/campaign-delivery-copy";
import { authorName } from "@/lib/campaign-pieces";
import { SEND_STATUS } from "@/lib/campaign-send-copy";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

export function DeliveryRecord({
  campaign,
  delivery,
  actions,
  onRename,
  children,
}: {
  campaign: Campaign;
  delivery: CampaignDeliveryDetail;
  actions?: ReactNode;
  /** Absent when the name can only be read. */
  onRename?: (name: string) => Promise<void>;
  children: ReactNode;
}) {
  const { t, language } = useLocale();
  const { tone, label } = delivery.send
    ? SEND_STATUS[delivery.send.status]
    : DELIVERY_STATUS[delivery.status];
  const { approval } = delivery;
  const date = (at: string) => formatEventDate(at, language, "dateTime");
  return (
    <RecordLayout
      header={
        <PageHeader
          context={<BackLink href={`/campaigns/${campaign.id}`} label={campaign.name} />}
          title={delivery.name}
          state={<StatusBadge tone={tone}>{t(label)}</StatusBadge>}
          secondaryActions={actions}
        />
      }
      aside={
        <PropertyList title={t("campaignDeliveryDetails")}>
          <TextProperty
            label={t("name")}
            value={delivery.name}
            maxLength={CAMPAIGN_NAME_MAX_LENGTH}
            required
            disabled={!onRename}
            onSave={async (name) => onRename?.(name ?? "")}
          />
          <Property label={t("campaignDeliveryKind")}>{t(DELIVERY_KIND[delivery.kind])}</Property>
          <Property label={t("campaignDeliveryAuthor")}>{authorName(delivery.author, t)}</Property>
          <Property label={t("lastUpdated")}>{date(delivery.updatedAt)}</Property>
          {approval && (
            <Property label={t("campaignDeliveryApprovedBy")}>{approverName(delivery, t)}</Property>
          )}
          {approval && (
            <Property label={t("campaignDeliveryApprovedAt")}>{date(approval.at)}</Property>
          )}
        </PropertyList>
      }
    >
      {children}
    </RecordLayout>
  );
}
