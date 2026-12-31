"use client";

import {
  CAMPAIGN_NAME_MAX_LENGTH,
  type Campaign,
  type CampaignDeliveryDetail,
} from "@hackos/shared/campaigns";
import Link from "next/link";
import type { ReactNode } from "react";
import { CampaignStateBadge } from "@/components/campaigns/state-badge";
import { BackLink } from "@/components/common/back-link";
import { PageHeader } from "@/components/common/page-header";
import {
  DayProperty,
  Property,
  PropertyList,
  TextProperty,
} from "@/components/common/property-list";
import { RecordLayout } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { approverName, DELIVERY_KIND, deliveryState } from "@/lib/campaign-delivery-copy";
import { authorName } from "@/lib/campaign-pieces";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";

export function DeliveryRecord({
  campaign,
  delivery,
  actions,
  onRename,
  onPlan,
  children,
}: {
  campaign: Campaign;
  delivery: CampaignDeliveryDetail;
  actions?: ReactNode;
  /** Absent when the name can only be read. */
  onRename?: (name: string) => Promise<void>;
  /** Absent when it has no day of its own to change. */
  onPlan?: (day: string | null) => Promise<void>;
  children: ReactNode;
}) {
  const { t, language } = useLocale();
  const { approval } = delivery;
  const date = (at: string) => formatEventDate(at, language, "dateTime");
  return (
    <RecordLayout
      header={
        <PageHeader
          context={
            <BackLink
              href={campaign.isTemplate ? "/campaigns?view=templates" : "/campaigns"}
              label={t(campaign.isTemplate ? "campaignTemplates" : "campaigns")}
            />
          }
          title={delivery.name}
          state={
            campaign.isTemplate ? (
              <StatusBadge tone="neutral">{t("campaignTemplate")}</StatusBadge>
            ) : (
              <CampaignStateBadge state={deliveryState(delivery)} />
            )
          }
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
          {(onPlan || delivery.plannedOn) && (
            <DayProperty
              label={t("campaignPlannedOn")}
              value={delivery.plannedOn}
              disabled={!onPlan}
              onSave={async (day) => onPlan?.(day)}
            />
          )}
          <Property label={t("campaignDeliveryKind")}>{t(DELIVERY_KIND[delivery.kind])}</Property>
          <Property label={t("campaignDeliveryAuthor")}>{authorName(delivery.author, t)}</Property>
          <Property label={t("lastUpdated")}>{date(delivery.updatedAt)}</Property>
          <Property label={t("campaignFiles")}>
            <Link href={`/campaigns/${campaign.id}`} className="underline underline-offset-4">
              {t("campaignSeeFiles")}
            </Link>
          </Property>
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
